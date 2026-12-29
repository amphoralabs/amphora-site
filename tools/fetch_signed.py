#!/usr/bin/env python3
"""Download the files listed in data/signed.json and check them before they are signed.

    python3 tools/fetch_signed.py <folder> [model name]

Takes the models without a signature in signatures/, or the one named. Each file must have the hash Hugging Face lists
for that exact version; only data formats are accepted, a .safetensors file must start as one, and no JSON file may name
custom code. Any doubt stops the run, so nothing is signed. Prints the folder names.
"""
import hashlib
import json
import re
import sys
import urllib.request
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent.parent
HUB = "https://huggingface.co"
ALLOWED = re.compile(r"(^|/)(LICENSE|[\w.-]+\.(safetensors|json|txt|md))$", re.ASCII)


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "amphora.sh model signing"}), timeout=60)


def published(model, revision):
    """The files of a version with their size and hash: SHA-256 for large files, git's SHA-1 for the others."""
    with get(f"{HUB}/api/models/{model}/tree/{revision}?recursive=true") as r:
        if r.headers.get("Link"):
            raise ValueError(f"{model}: the file list has more than one page")
        return {f["path"]: f for f in json.load(r) if f["type"] == "file"}


def download(url, path, entry):
    lfs = entry.get("lfs")
    digest = hashlib.sha256() if lfs else hashlib.sha1(b"blob %d\0" % entry["size"])
    size = 0
    path.parent.mkdir(parents=True, exist_ok=True)
    with get(url) as r, path.open("wb") as out:
        while chunk := r.read(1 << 20):
            digest.update(chunk)
            size += len(chunk)
            out.write(chunk)
    if size != entry["size"] or digest.hexdigest() != (lfs["oid"] if lfs else entry["oid"]):
        raise ValueError(f"{path}: not the file Hugging Face lists")


def no_custom_code(value):
    if isinstance(value, dict):
        return "auto_map" not in value and all(map(no_custom_code, value.values()))
    return all(map(no_custom_code, value)) if isinstance(value, list) else True


def check(path):
    if not ALLOWED.search(path.as_posix()):
        raise ValueError(f"{path}: this kind of file is not signed")
    if path.suffix == ".safetensors":
        with path.open("rb") as f:
            length = int.from_bytes(f.read(8), "little")
            if not 2 <= length <= 100_000_000 or not isinstance(json.loads(f.read(length)), dict):
                raise ValueError(f"{path}: not a safetensors file")
    if path.suffix == ".json" and not no_custom_code(json.loads(path.read_text())):
        raise ValueError(f"{path}: names custom code")


def main():
    out, only = Path(sys.argv[1]), sys.argv[2] if len(sys.argv) > 2 else ""
    models = json.loads((ROOT / "data/signed.json").read_text())["models"]
    if only and only not in [m["id"] for m in models]:
        sys.exit(f"{only} is not in data/signed.json")
    for m in models:
        name = m["id"].replace("/", "--").lower()
        if m["id"] != only if only else (ROOT / "signatures" / f"{name}.sig").exists():
            continue
        if not re.fullmatch(r"[0-9a-f]{40}", m["revision"]):
            sys.exit(f"{m['id']}: the version must be a full commit hash")
        listed = published(m["id"], m["revision"])
        for file in m["files"]:
            if ".." in file or not ALLOWED.search(file):
                sys.exit(f"{m['id']}: {file} is not signed")
            download(f"{HUB}/{m['id']}/resolve/{m['revision']}/{quote(file)}", out / name / file, listed[file])
            check(out / name / file)
        print(name, flush=True)


if __name__ == "__main__":
    main()
