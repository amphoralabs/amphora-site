# amphora-site

Static marketing site for [amphora.sh](https://amphora.sh), deployed via GitHub Pages.

## Layout

- `index.html` — landing page
- `404.html` — not-found page
- `style.css` — styles for the landing page. Browsers cache it for hours: after changing it, update the
  `?v=` in `index.html`'s stylesheet link (first 8 characters of `sha256sum style.css`).
- `how-it-works.svg` — the diagram from the amphora README (`docs/images/how-it-works.svg`)
- `CNAME` — custom domain (`amphora.sh`)
- `.nojekyll` — disables Jekyll processing of the static HTML
