# `@orvo/screenshots`

Deterministic Playwright screenshot harness for Orvo's documentation (`apps/site/static/docs/screenshots/product/*.webp`) and landing-page assets (`apps/site/src/lib/assets/*.png`).

It mounts the real `apps/app` SvelteKit route pages and components directly in Vite (`vite.config.ts` aliases `$app/*`, `$lib/*`, and `@app/*`) backed by deterministic Cartlane telemetry fixtures and browser/API stubs so screenshots stay aligned with the production UI without needing ClickHouse, Postgres, or auth.

## Commands

Run from the repository root (`/home/dfemayi/work/orvo-sh/orvo`):

```bash
# Interactive preview server on http://127.0.0.1:4180
pnpm dev:screenshots

# Capture all 27 screenshots (6 landing PNGs + 15 docs WebPs + 6 product WebPs)
pnpm capture:screenshots

# Capture only documentation WebPs (or use apps/site script)
pnpm --filter @orvo/screenshots run capture:docs

# Capture only landing-page PNGs
pnpm --filter @orvo/screenshots run capture:landing

# Capture only the /product page WebPs
pnpm --filter @orvo/screenshots exec playwright test -g "\[product\]"

# Capture a single screenshot by manifest id
pnpm --filter @orvo/screenshots exec playwright test -g "deployment-marker-hover"
```

Example preview URLs while running `pnpm dev:screenshots`:

- `http://127.0.0.1:4180/?dashboard=api-monitoring&docs=1`
- `http://127.0.0.1:4180/?scene=overview-marker-docs`
- `http://127.0.0.1:4180/?scene=deployments-docs`
- `http://127.0.0.1:4180/?scene=metrics-docs`

## Output formats

- **Documentation screenshots** (`group: "docs"`): encoded with `sharp` as `.webp` (`lossless: true`) in `apps/site/static/docs/screenshots/product/`.
- **Landing-page assets** (`group: "landing"`): written as `.png` in `apps/site/src/lib/assets/` so static Vite imports on the marketing site remain unchanged.
- **Product page screenshots** (`group: "product"`): captured at 2x and written as `.webp` in `apps/site/src/lib/assets/product/`.

## Adding or updating a screenshot

1. **Add deterministic data** in `src/fixtures/product-fixtures.ts` (anchored to `FIXED_NOW_ISO`), `src/fixtures/dashboards.ts`, or `src/fixtures/trace-fixture.ts`. Note that any `.remote` import inside `apps/app` route components is automatically stubbed by `src/stubs/remote.ts`.
2. **Mount the route or scene component** in `src/App.svelte` behind a `?scene=<name>` query parameter. Prefer importing real route pages from `@app/routes/(dashboard)/a/[app_id]/...` directly rather than building replicas.
3. **Register the shot** in `capture/manifest.ts` with `id`, `group`, `url`, `output`, `viewport`, `prepare` assertions, and optional `getClip` bounds for cropped callout shots (like `deployment-marker-hover`).
4. **Verify visually and run checks**:

```bash
pnpm --filter @orvo/screenshots run build
pnpm --filter @orvo/screenshots exec playwright test -g "<id>"
```

## Directory layout

- `capture/manifest.ts`: Source-of-truth list of every screenshot, viewport, preparation step, clip region, and destination path.
- `capture/capture.spec.ts`: Playwright runner that freezes system clock (`2026-11-26T12:30:00Z`), disables animations, captures PNG/WebP via `sharp`, and logs output sizes.
- `src/stubs/`: Minimal replacements for SvelteKit (`$app/*`), `$env/dynamic/public`, `auth-client`, `remote` endpoints, and UI state stores (`left-rail`, `deployment-markers`, `auto-refresh`, `now`).
- `src/fixtures/`: Deterministic Cartlane datasets and trace/log sample data.
- `src/scenes/`: Custom harness wrappers where a UI state needs pre-opened drawers or simulated chat (`logs`, `trace`, `scout`, `service-map`).
