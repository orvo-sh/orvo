# Dashboard screenshots

Client-only preview of the four marketing dashboards, using the production
`DashboardGrid`, `PanelContent`, radial charts, shared controls and app CSS.
Page data, inactive shell contexts and remote transport are replaced locally.
The sidebar, app switcher and page header are the current production components.
No SvelteKit server, authentication, credentials, workers or databases run.

From the repository root:

```sh
pnpm --filter app dev:marketing
```

Open `http://127.0.0.1:4180/?dashboard=infrastructure-monitoring`.
Other choices: `api-monitoring`, `ai-llm-monitoring`, `error-monitoring`.

To regenerate all four PNGs:

```sh
pnpm --filter site capture:screenshots
```

The capture starts its own isolated preview and renders a 1440×900 viewport and writes 2160×1350 light-mode images to
`apps/site/src/lib/assets/dashboard-*-monitoring-screenshot.png`. On macOS it uses
Google Chrome; set `PLAYWRIGHT_CHROME_PATH` for a different browser executable.
On other platforms, install Playwright Chromium first.

All data is synthetic. Dates and time zones are fixed, API counts and HTTP status
breakdowns reconcile, AI request and token breakdowns reconcile, and the log error
rate is computed from the total logs and errors. Time-series count buckets sum to
the displayed totals. Network ingress uses the supported host grouping; it does
not invent a received/transmitted grouping absent from the dashboard builder.

For a production bundle without the app server:

```sh
pnpm --filter app exec vite build --config vite.marketing.config.ts
```

Output: `apps/app/node_modules/.cache/dashboard-marketing`.

Sample series are generated with NumPy negative-binomial count sampling,
independent seeded noise, discrete incident regimes and autoregressive host
metrics. There is no sinusoidal or Gaussian smoothing. Count totals are reconciled
by largest-remainder allocation. Regenerate with `python generate-samples.py`
from this directory (requires NumPy). The checked-in JSON keeps capture dependency-free.

Cartlane logo source: local Downloads asset, copied unchanged into `assets/`.

The landing-page trace investigation is available at
`http://127.0.0.1:4180/?scene=trace`. It reuses the production app shell and span
waterfall, with a synthetic Cartlane checkout trace and Scout diagnosis rendered
with the same Markdown renderer and shared controls as chat. Three dashboards
are pinned; the user avatar uses initials. Capture fixes both waterfall scroll
axes and the Scout response scroll position, then writes
`apps/site/src/lib/assets/dashboard-trace-screenshot.png` at 2160×1230.
To regenerate only this image:

```sh
pnpm --filter app exec playwright test --config playwright.marketing.config.ts -g 'capture Cartlane trace'
```

## Product docs captures

Use the same local preview, light mode, a 1405×800 CSS viewport, and a 2× device scale. These scenes all use synthetic Cartlane data and a generic demo identity:

- `/?scene=logs-docs`: volume and recent checkout events.
- `/?scene=logs-docs&detail=1`: the payment timeout record with its trace link.
- `/?scene=trace-docs`: the trace waterfall with the connection-pool span selected.
- `/?dashboard=api-monitoring&docs=1`: panels for API monitoring.
- `/?scene=scout-docs`: the same checkout trace with Scout’s diagnosis.

Capture without browser chrome or callouts. The docs images live in `apps/site/static/docs/screenshots/product/`.

## Service map preview

`/?scene=service-map` renders the production service map, header, and right rail with synthetic Cartlane telemetry, including external Stripe, Resend, Postgres, Redis, and Kafka dependencies. `/?scene=service-map-docs` uses the demo user identity for product docs captures (`service-map.png` and `service-map-inspector.png` in `apps/site/static/docs/screenshots/product/`). `&empty=1` shows the empty state; `&theme=dark` previews dark mode. This preview uses the same Orvo renderer, D3 gestures, and ELK layout as the authenticated page; only the data and time/refresh transport are fixtures.

To regenerate only the service map docs screenshots:

```sh
pnpm --filter app exec playwright test --config playwright.marketing.config.ts -g 'capture Service map'
```
