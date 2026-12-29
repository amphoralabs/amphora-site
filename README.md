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
- `how-it-works.svg` — the diagram from the amphora README (`docs/images/how-it-works.svg`)
- `CNAME` — custom domain (`amphora.sh`)
- `.nojekyll` — disables Jekyll processing of the static HTML

## Preview

```bash
python3 build.py && python3 -m http.server -d _site   # http://localhost:8000
```

Opening a page file directly shows it without its header and footer.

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
