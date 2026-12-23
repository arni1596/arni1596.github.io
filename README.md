# Ishani Talukder

This repository is the source for a static GitHub Pages portfolio. It shows business-analysis case studies, analytics summaries, and browser demos so a reviewer can open the work without a backend.

## Run It Locally

```bash
git clone https://github.com/arni1596/arni1596.github.io.git
cd arni1596.github.io
python3 -m http.server 8765 --bind 127.0.0.1
```

Open http://127.0.0.1:8765/. There is no package install. The site is the files in the repo root.

## How It Works & Trade-offs

- GitHub Pages serves the repo root as static files. `.nojekyll` skips Jekyll, so paths such as `/assets` and `/projects` stay as written.
- `index.html` and `projects/bellhaven/` are hand-written HTML and CSS. The exhibition and several project pages are prerendered HTML plus bundled scripts in `assets/` and `exhibition/scene.js`.
- The homepage risk score is calculated in the browser from four sliders. Billing reconciliation runs in `projects/billing-reconciliation/engine.mjs` on generated fictional charges stored as integer cents.
- The calendar exhibit loads Pyodide 0.29.3 from jsDelivr and runs the Python rules in `labs/calendar` inside a worker. The two analytical homepage charts are static SVGs derived from the published baseline results. The source datasets stay in other repositories.
- This stays inside one browser tab. A 5,000-row billing sample is an in-memory loop, the calendar demo fails if the CDN is blocked, and the exhibition bundle is not rebuilt from source here. Absolute paths assume the site is hosted at the domain root.

## Verify the portfolio

The browser check in `.github/workflows/portfolio-qa.yml` checks the flagship index, keyboard navigation, content images, local links and responsive layouts at 390, 768 and 1440 pixels. To run it locally, start the static server above, install the workflow's pinned Playwright version and run `node .github/scripts/check-portfolio.cjs`.

[Live portfolio](https://arni1596.github.io/)
