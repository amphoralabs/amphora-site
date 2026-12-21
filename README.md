# amphora-site

Static marketing site for [amphora.sh](https://amphora.sh), deployed via GitHub Pages.

## Layout

- `index.html` — landing page
- `404.html` — not-found page
- `blog/` — blog: `index.html` (post list), `feed.xml` (Atom feed), `post-template.html` (copy for each post)
- `style.css` — styles for the landing page. Browsers cache it for hours: after changing it, update the
  `?v=` in every page's stylesheet link (first 8 characters of `sha256sum style.css`; `index.html` and `blog/`).
- `how-it-works.svg` — the diagram from the amphora README (`docs/images/how-it-works.svg`)
- `CNAME` — custom domain (`amphora.sh`)
- `.nojekyll` — disables Jekyll processing of the static HTML

## Adding a blog post

1. Copy `blog/post-template.html` to `blog/YYYY-MM-DD-slug/index.html` and replace every placeholder (title,
   summary, date, URL in `canonical` and `og:url`). Remove its `<meta name="robots" content="noindex">` line.
2. Add an `<li>` at the top of the list in `blog/index.html` and an `<entry>` at the top of `blog/feed.xml`
   (also set the feed's `<updated>`), following the commented example in each.
3. With the first post: remove the `noindex` line from `blog/index.html` and add a Blog link to the menu,
   both copies, and the footer of `index.html`.
