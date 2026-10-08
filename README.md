# amphora-site

Static marketing site for [amphora.sh](https://amphora.sh), deployed via GitHub Pages.

Source of truth for page content lives in the private
[amphoralabs/amphora-internal](https://github.com/amphoralabs/amphora-internal) repo under
`website/`; changes there are synced to this repo's `main` branch, which triggers the
[Deploy Pages](.github/workflows/deploy-pages.yml) workflow.

## Layout

- `index.html` — landing page
- `404.html` — not-found page
- `CNAME` — custom domain (`amphora.sh`)
- `.nojekyll` — disables Jekyll processing of the static HTML
