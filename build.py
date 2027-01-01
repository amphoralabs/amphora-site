#!/usr/bin/env python3
"""Build the site into _site/: copy the files and fill in the shared header and footer.

    python3 build.py                                  # build and check
    python3 build.py && python3 -m http.server -d _site   # preview on http://localhost:8000

The model table and the model pages are made from data/models.json (written by tools/collect.mjs), the two
templates/ and the texts in data/models/.

A page holds the lines <!-- header --> and <!-- footer -->, replaced by partials/header.html and
partials/footer.html. Nothing is written when a check fails.
"""
import html
import json
import posixpath
import re
import shutil
import subprocess
import sys
from datetime import datetime
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "_site"
SITE = "https://amphora.sh"
NOT_PUBLISHED = ("build.py", "partials/", "templates/", "tools/", "data/", ".github/", ".gitignore", "LICENSE.md")
NO_HEADER = {"404.html", "social/card.html"}  # pages with their own layout
TEMPLATE = "blog/post-template.html"  # its links are placeholders
CHECKER = "check/index.html"  # the fragment of a link to it is a model name, not a place in the page
MARKERS = ("<!-- header -->", "<!-- footer -->")


def fill(path, text, partials):
    """Fill the markers. Booking links carry the page's name, so bookings show where they came from."""
    page = posixpath.dirname(path)
    name = page.replace("/", "-") or "home"
    for marker, partial in zip(MARKERS, partials):
        partial = partial.replace("{{page}}", name).replace("{{root}}", "/" if page else "")
        partial = partial.replace("{{year}}", str(datetime.now().year))
        text = text.replace(marker, partial)
    return text


def slug(model_id):
    return model_id.replace("/", "--").lower()


def number(n):
    return f"{n / 1e6:.1f} million" if n >= 1e6 else f"{n:,}"


def plural(n, one):
    return f"{n} {one}" + ("" if n == 1 else "s")


def names(found):
    text = ", ".join(f"<code>{html.escape(f)}</code>" for f in found["first"])
    more = found["count"] - len(found["first"])
    return text + (f" and {more} more" if more else "")


def replace(template, values):
    """Fill {{name}} in one pass, so that no value can bring in another placeholder."""
    return re.sub(r"\{\{(\w+)\}\}", lambda m: values.get(m[1], m[0]), template)


def summary(m):
    """One sentence with the findings, for the page and for search results."""
    signed = "has a file that looks like a signature" if m["signature"]["count"] else "has no signature file"
    parts = [plural(m["pickle"]["count"], "pickle file"), plural(m["safetensors"], "safetensors file") + (" (by name, not all could be opened)" if m["unreadable"] > m["unknown"]["count"] else ""),
             plural(m["python"]["count"], "Python file")]
    code = {None: "Its configuration could not be read.", True: "Its configuration names custom code.",
            False: "Its configuration names no custom code."}[None if m["codeFrom"] is None else bool(m["codeFrom"])]
    closed = m["unknown"]["count"]
    unseen = f" {plural(closed, 'more file')} with a pickle ending could not be opened." if closed else ""
    return f"{m['id']} {signed}. We found {parts[0]}, {parts[1]} and {parts[2]}.{unseen} {code}"


def model_page(m, template, checked):
    def row(label, value, detail=""):
        return f"        <tr><td>{label}</td><td><strong>{value}</strong>{'<br>' + detail if detail else ''}</td></tr>"

    code_from = m["codeFrom"]
    facts = [
        row("Signature file", "Yes, not verified by us" if m["signature"]["count"] else "None", names(m["signature"])),
        row("Pickle files (can run code when loaded)", m["pickle"]["count"], names(m["pickle"])),
        row("Safetensors files (cannot run code)", m["safetensors"], "counted by name, not all could be opened" if m["unreadable"] > m["unknown"]["count"] else ""),
        row("Python files", m["python"]["count"], names(m["python"])),
        row("Custom code named in the configuration", "Could not be read" if code_from is None else "Yes" if code_from else "No",
            "from " + ", ".join(f"<code>{html.escape(c)}</code>" for c in code_from) if code_from else ""),
    ]
    if m["otherContent"]["count"]:
        facts.append(row("Pickle ending, other content", m["otherContent"]["count"], names(m["otherContent"])))
    if m["unknown"]["count"]:
        facts.append(row("Pickle ending, could not be opened", m["unknown"]["count"], names(m["unknown"])))
    if m["disguised"]["count"]:
        facts.append(row("Named <code>.safetensors</code>, other content", m["disguised"]["count"], names(m["disguised"])))
    if m["unreadable"]:
        facts.append(row("Weight files that could not be opened", m["unreadable"], "this model needs approval" if m["gated"] else ""))
    facts += [row("License, as stated on Hugging Face", html.escape(m["license"] or "not stated")),
              row("Downloads in the last 30 days", number(m["downloads"]))]

    note = (ROOT / "data/models" / f"{slug(m['id'])}.html").read_text()
    written_for = re.match(r"<!-- written for (\w{40}) -->\n", note)
    if not written_for:
        sys.exit(f"data/models/{slug(m['id'])}.html: the first line must name the version it was written for")
    note = note[written_for.end():].rstrip("\n")
    if written_for[1] != m["sha"]:
        note += (f"\n    <p><em>We wrote this for version <code>{written_for[1][:12]}</code>. The model has changed since; the table above "
                 "is current.</em></p>")
    download = ""
    if m["safetensors"] and m["leaveOut"] and not code_from:
        flags = "".join(f' \\\n  --exclude "*{html.escape(e)}"' for e in m["leaveOut"])
        download = f"""
    <h2>Download it without the pickle and Python files</h2>
    <p>This takes the exact version we checked and leaves out the Python files and the files with a pickle ending:</p>
    <pre><code>hf download {m['id']} --revision {m['sha']} \\
  --local-dir model{flags}</code></pre>
"""
    return replace(template, {"id": m["id"], "name": m["id"].split("/")[-1], "slug": slug(m["id"]), "sha": m["sha"], "short": m["sha"][:12],
                              "summary": html.escape(summary(m)), "checked": checked, "facts": "\n".join(facts), "note": note,
                              "download": download})


def model_pages():
    """The table of models and a page for each featured one."""
    data = json.loads((ROOT / "data/models.json").read_text())
    when = datetime.strptime(data["checked"], "%Y-%m-%dT%H:%MZ")
    checked = f"{when.day} {when:%B %Y}"
    for m in data["models"]:
        # The names go into addresses and commands. Hugging Face allows nothing else.
        if not re.fullmatch(r"[\w.-]+(/[\w.-]+)?", m["id"], re.ASCII) or not re.fullmatch(r"[0-9a-f]{40}", m["sha"]):
            sys.exit(f"data/models.json: unexpected name or version: {m['id']!r} {m['sha']!r}")
    rows = []
    for m in data["models"]:
        link = f"/models/{slug(m['id'])}/" if m["id"] in data["featured"] else f"/check/#{m['id']}"
        unsure = "?" if m["unknown"]["count"] else ""
        cells = [number(m["downloads"]), "Yes" if m["signature"]["count"] else "No", f"{m['pickle']['count']}{unsure}", m["safetensors"],
                 m["python"]["count"], "?" if m["codeFrom"] is None else "Yes" if m["codeFrom"] else "No"]
        rows.append(f'        <tr><td><a href="{link}">{m["id"]}</a></td>' + "".join(f"<td>{c}</td>" for c in cells) + "</tr>")
    signed = sum(1 for m in data["models"] if m["signature"]["count"])
    line = {0: "None of them has a signature file.", 1: "One of them has a signature file."}.get(signed, f"{signed} of them have a signature file.")
    pages = {"models/index.html": replace((ROOT / "templates/models.html").read_text(), {
        "count": str(len(rows)), "signed": line, "checked": checked, "rows": "\n".join(rows)})}
    template = (ROOT / "templates/model.html").read_text()
    for m in data["models"]:
        if m["id"] in data["featured"]:
            pages[f"models/{slug(m['id'])}/index.html"] = model_page(m, template, checked)
    return pages, f"{when:%Y-%m-%d}"


def signed_page():
    """The page of the models we signed, and the same list as JSON."""
    data = json.loads((ROOT / "data/signed.json").read_text())
    rows, commands, models = [], [], []
    for m in data["models"]:
        name = slug(m["id"])
        if not (ROOT / "signatures" / f"{name}.sig").exists():
            continue
        if not m.get("signed"):
            sys.exit(f"data/signed.json: {m['id']} has a signature but no date")
        withdrawn = m.get("withdrawn")
        models.append({**m, "signature": f"{SITE}/signatures/{name}.sig", "withdrawn": withdrawn})
        rows.append(f"""        <tr><td>{m['id']}</td><td><a href="https://huggingface.co/{m['id']}/tree/{m['revision']}"><code>{m['revision'][:12]}</code></a></td>
          <td><a href="/signatures/{name}.sig">{name}.sig</a></td><td>{m['signed']}</td><td>{"Withdrawn: " + html.escape(withdrawn) if withdrawn else "Active"}</td></tr>""")
        if not withdrawn:
            commands.append(f"""    <details{"" if commands else " open"}><summary>{m['id']}</summary>
    <pre><code>hf download {m['id']} --revision {m['revision']} \\
  --local-dir {name} \\
  {" ".join(m['files'])}
rm -r {name}/.cache
curl -fO {SITE}/signatures/{name}.sig
model_signing verify sigstore {name} --signature {name}.sig \\
  --identity {data['identity']} \\
  --identity_provider {data['issuer']}</code></pre></details>""")
    page = replace((ROOT / "templates/signed.html").read_text(), {
        "count": str(len(models)), "rows": "\n".join(rows), "commands": "\n".join(commands), "identity": data["identity"], "issuer": data["issuer"]})
    return page, json.dumps({**data, "models": models}, indent=1) + "\n"


class Page(HTMLParser):
    def __init__(self, text):
        super().__init__()
        self.links, self.ids, self.tags = [], set(), []
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        self.tags.append(tag)
        for key, value in attrs:
            if key == "id":
                self.ids.add(value)
            elif key in ("href", "src") and value:
                self.links.append(value)


def target(path, link):
    """The published file a link points to and its #fragment, or None for another site."""
    if link.startswith(SITE):
        link = link[len(SITE):] or "/"
    url = urlsplit(link)
    if url.scheme or url.netloc:
        return None
    file = unquote(url.path)
    if not file:
        return path, url.fragment
    file = posixpath.normpath(posixpath.join("/" + posixpath.dirname(path), file)).lstrip("/") + (
        "/" if file.endswith("/") else "")
    if file in ("", "/") or file.endswith("/"):
        file = file.lstrip("/") + "index.html"
    return file, url.fragment


def check(sources, pages, files, sitemap):
    errors = []
    parsed = {path: Page(text) for path, text in pages.items()}
    for path, page in parsed.items():
        if path not in NO_HEADER:
            for marker in MARKERS:
                if sources[path].count(marker) != 1:
                    errors.append(f"{path}: needs exactly one {marker}")
            for tag in ("header", "footer"):
                if page.tags.count(tag) != 1:
                    errors.append(f"{path}: has {page.tags.count(tag)} <{tag}> elements, needs one")
        if "title" not in page.tags:
            errors.append(f"{path}: no <title>")
        if re.search(r"\{\{\w+\}\}", pages[path]) or any(marker in pages[path] for marker in MARKERS):
            errors.append(f"{path}: a placeholder was not filled in")
        for link in page.links if path != TEMPLATE else ():
            found = target(path, link)
            if not found:
                continue
            file, fragment = found
            if file not in files:
                errors.append(f"{path}: broken link {link}")
            elif fragment and file != CHECKER and file in parsed and fragment not in parsed[file].ids:
                errors.append(f"{path}: no #{fragment} in {file} ({link})")
    for url in re.findall(r"<loc>(.*?)</loc>", sitemap):
        if target("", url)[0] not in files:
            errors.append(f"sitemap.xml: {url} does not exist")
    return errors


def main():
    listed = subprocess.run(["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
                            cwd=ROOT, check=True, capture_output=True, text=True).stdout.split("\0")
    files = sorted({f for f in listed if f and not f.startswith(NOT_PUBLISHED) and (ROOT / f).is_file()})
    partials = [(ROOT / "partials" / f).read_text().rstrip("\n") for f in ("header.html", "footer.html")]
    sources = {f: (ROOT / f).read_text() for f in files if f.endswith(".html")}
    made, checked = model_pages()
    sources.update(made)
    sources["signed/index.html"], signed_list = signed_page()
    pages = {f: fill(f, text, partials) for f, text in sources.items()}
    copies = {"sitemap.xml": (ROOT / "sitemap.xml").read_text(), "models/data.json": (ROOT / "data/models.json").read_text(),
              "signed/list.json": signed_list}
    entries = "".join(f"  <url><loc>{SITE}/{posixpath.dirname(f)}/</loc><lastmod>{checked}</lastmod></url>\n" for f in made)
    copies["sitemap.xml"] = copies["sitemap.xml"].replace("</urlset>", entries + "</urlset>")
    files = sorted({*files, *pages, *copies})
    errors = check(sources, pages, set(files), copies["sitemap.xml"])
    if errors:
        sys.exit("\n".join(errors) + f"\n{len(errors)} problem(s), nothing was built")
    shutil.rmtree(OUT, ignore_errors=True)
    for f in files:
        (OUT / f).parent.mkdir(parents=True, exist_ok=True)
        if f in pages or f in copies:
            (OUT / f).write_text(pages[f] if f in pages else copies[f])
        else:
            shutil.copyfile(ROOT / f, OUT / f)
    print(f"built {len(pages)} pages, {len(files)} files in _site/")


if __name__ == "__main__":
    main()
