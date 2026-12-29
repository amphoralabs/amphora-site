#!/usr/bin/env python3
"""Build the site into _site/: copy the files and fill in the shared header and footer.

    python3 build.py                                  # build and check
    python3 build.py && python3 -m http.server -d _site   # preview on http://localhost:8000

A page holds the lines <!-- header --> and <!-- footer -->, replaced by partials/header.html and
partials/footer.html. Nothing is written when a check fails.
"""
import posixpath
import re
import shutil
import subprocess
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "_site"
SITE = "https://amphora.sh"
NOT_PUBLISHED = ("build.py", "partials/", ".github/", ".gitignore")
NO_HEADER = {"404.html", "social/card.html"}  # pages with their own layout
TEMPLATE = "blog/post-template.html"  # its links are placeholders
MARKERS = ("<!-- header -->", "<!-- footer -->")


def fill(path, text, partials):
    """Fill the markers. Booking links carry the page's name, so bookings show where they came from."""
    page = posixpath.dirname(path)
    name = page.replace("/", "-") or "home"
    for marker, partial in zip(MARKERS, partials):
        partial = partial.replace("{{page}}", name).replace("{{root}}", "/" if page else "")
        text = text.replace(marker, partial)
    return text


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


def check(sources, pages, files):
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
        if "{{" in "".join(page.links) or any(marker in pages[path] for marker in MARKERS):
            errors.append(f"{path}: a placeholder was not filled in")
        for link in page.links if path != TEMPLATE else ():
            found = target(path, link)
            if not found:
                continue
            file, fragment = found
            if file not in files:
                errors.append(f"{path}: broken link {link}")
            elif fragment and file in parsed and fragment not in parsed[file].ids:
                errors.append(f"{path}: no #{fragment} in {file} ({link})")
    for url in re.findall(r"<loc>(.*?)</loc>", (ROOT / "sitemap.xml").read_text()):
        if target("", url)[0] not in files:
            errors.append(f"sitemap.xml: {url} does not exist")
    return errors


def main():
    listed = subprocess.run(["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
                            cwd=ROOT, check=True, capture_output=True, text=True).stdout.split("\0")
    files = sorted({f for f in listed if f and not f.startswith(NOT_PUBLISHED) and (ROOT / f).is_file()})
    partials = [(ROOT / "partials" / f).read_text().rstrip("\n") for f in ("header.html", "footer.html")]
    sources = {f: (ROOT / f).read_text() for f in files if f.endswith(".html")}
    pages = {f: fill(f, text, partials) for f, text in sources.items()}
    errors = check(sources, pages, set(files))
    if errors:
        sys.exit("\n".join(errors) + f"\n{len(errors)} problem(s), nothing was built")
    shutil.rmtree(OUT, ignore_errors=True)
    for f in files:
        (OUT / f).parent.mkdir(parents=True, exist_ok=True)
        if f in pages:
            (OUT / f).write_text(pages[f])
        else:
            shutil.copyfile(ROOT / f, OUT / f)
    print(f"built {len(pages)} pages, {len(files)} files in _site/")


if __name__ == "__main__":
    main()
