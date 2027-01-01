# amphora-site

Static marketing site for [amphora.sh](https://amphora.sh), deployed via GitHub Pages.

## Layout

- `build.py` — builds the published site into `_site/`: copies the files and fills in the shared header and footer. It
  stops, and nothing is published, when a page lacks either, an internal link or anchor is broken, or a page in
  `sitemap.xml` does not exist. Runs on every pull request and before every deploy; needs only Python 3 and git
- `partials/` — `header.html` and `footer.html`, one copy for all pages. A page holds the lines `<!-- header -->` and
  `<!-- footer -->` where they go
- `index.html` — landing page
- `404.html` — not-found page
- `guides/` — evergreen guides, one question each: `index.html` (list) and one folder per guide (TechArticle
  JSON-LD with breadcrumbs, `card.png`); a new guide also goes into `sitemap.xml`, `llms.txt` and the list's JSON-LD
- `blog/` — blog: `index.html` (post list), `feed.xml` (Atom feed), `post-template.html` (copy for each post)
- `check/` — the model check: `check.js` (page) and `rules.js` (what is read from Hugging Face and how it is judged,
  shared with `tools/collect.mjs`). After changing either, update the `?v=` in `check/index.html` and in the first line of `check.js`
- `data/` — `models.json` (what the most downloaded models contain, written by `tools/collect.mjs`, never by hand),
  `models/` (`featured.json`: the models with their own page; one text per page, whose first line names the version it
  was written for) and `signed.json` (the model versions and files we sign)
- `templates/` — the model table (`/models/`) and a model's page, filled in by `build.py` from `data/`, which also adds
  them to the sitemap. `models.js` filters the table
- `tools/` — `collect.mjs`, `fetch_signed.py` (downloads and checks the files to sign), the pinned signing tool, tests
- `privacy/`, `impressum/` — privacy notice and legal notice, linked from every footer, `noindex`. Update the privacy
  notice (and its date) when the site, analytics, email or booking service changes
- `style.css` — styles for the landing page. Browsers cache it for hours: after changing it, update the
  `?v=` in every page's stylesheet link (first 8 characters of `sha256sum style.css`; `index.html` and `blog/`).
- `consent.js` — cookie banner and Google Analytics (Google Tag Manager), which loads only after "Accept" and only on
  amphora.sh. Every page with a footer includes it, with a `?v=` like the stylesheet's: update it after a change
- `fonts/` — Inter and Cinzel (Latin subset, SIL Open Font License), served from this site; no Google Fonts
- `social/` — `card.html` (source of the 1200x630 share images), `card.png` (the site's share image) and
  `render.sh` (renders a card with headless Chrome: `social/render.sh <out.png> [title] [kicker]`)
- `sitemap.xml`, `robots.txt`, `llms.txt` — for search and AI engines: update them when a page is added
- `media/` — `demo.gif`, the demo on the landing page, from the amphora README (`docs/images/demo.gif`)
- `logos/` — logos of the projects in the "Works with what you run" strip, sources in `logos/README.md`
- `how-it-works.svg` — the diagram from the amphora README (`docs/images/how-it-works.svg`)
- `CNAME` — custom domain (`amphora.sh`)
- `.nojekyll` — disables Jekyll processing of the static HTML

## Preview

```bash
python3 build.py && python3 -m http.server -d _site   # http://localhost:8000
```

Opening a page file directly shows it without its header and footer.

## Model data

The workflow `models.yml` runs `tools/collect.mjs` every day, commits `data/models.json` to `main` and deploys: pull before
you start work. When too many models cannot be read it fails and the old data stays. It also fails,
without naming the model, when a `.safetensors` file holds something else: that needs a private look before it is published. A
run by hand prints the names. When a finding may be public, add it to `data/reviewed.json` as `"model name/file"`. By hand:

```bash
node tools/collect.mjs && python3 build.py
node --test tools/rules.test.mjs tools/review.test.mjs && python3 tools/fetch_signed_test.py
```

The texts state findings, the version and the date, and what was not checked. They never call a model safe or harmful.

The licenses of the data and of everything else are in [LICENSE.md](LICENSE.md).

## Signing models

The workflow `sign-models.yml`, started by hand, downloads the files listed in `data/signed.json` at a fixed version,
compares them with the hashes Hugging Face lists, refuses anything but data formats, and signs them with
[OpenSSF Model Signing](https://github.com/sigstore/model-transparency). There is no key: the signer is the workflow's own
identity (`identity` in `data/signed.json`), so change its file name or branch only on purpose. Every signature is entered in
Sigstore's public log and stays there.

A person then checks the artifact (`modelverify` and `model_signing verify sigstore`), copies the files to `signatures/`, sets
`signed` (the date) for each model in `data/signed.json` and opens a pull request; `build.py` makes `/signed/` from them. To
withdraw a signature, set `withdrawn` to the reason and leave the file: the page and `/signed/list.json` then say so.

To update the pinned tool, run `pip-compile --generate-hashes --strip-extras` on
`tools/signing-requirements.in` with the Python version of the runner.

## Adding a blog post

1. Copy `blog/post-template.html` to `blog/YYYY-MM-DD-slug/index.html` and replace every placeholder (title,
   summary, date, URL in `canonical`, `og:url`, `og:image` and the JSON-LD block). Remove its
   `<meta name="robots" content="noindex">` line.
   Render its share image: `social/render.sh blog/YYYY-MM-DD-slug/card.png "Post title" "Blog · Topic"`.
2. Add an `<li>` at the top of the list in `blog/index.html` and an `<entry>` at the top of `blog/feed.xml`
   (also set the feed's `<updated>`), following the commented example in each.
3. Add the post to `sitemap.xml` (and set the blog page's `<lastmod>`), to the blog list in `llms.txt`, and
   to the `blogPost` list in the JSON-LD of `blog/index.html`.

The landing page's JSON-LD carries `softwareVersion`: update it with each release.
