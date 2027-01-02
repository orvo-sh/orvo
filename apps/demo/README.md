# `@orvo/demo`

Static interactive Orvo demo backed by deterministic Cartlane fixtures and real `apps/app` Svelte components. Built as a standalone Vite SPA (`dist/`) for Cloudflare static assets (`wrangler.jsonc` / `public/_redirects`) with no backend, credentials, database connections, or production analytics.

## Commands

```bash
# Local preview on http://127.0.0.1:4185
pnpm dev:demo

# Build static Cloudflare bundle to apps/demo/dist
NODE_OPTIONS="--max-old-space-size=850" pnpm build:demo

# Run connected journey and guardrail tests
NODE_OPTIONS="--max-old-space-size=850" pnpm --filter @orvo/demo test
```

## Scope and boundaries

- Reuses shipped `apps/app` route pages and shared `@repo/components` UI directly while leaving `@orvo/screenshots` untouched.
- Anchored primary-blue coachmark tooltips guide the 4-step Cartlane failure investigation on real product controls: Overview `v2.14.3` deployment pin → Deployment `Error traces` action → failed `POST /v1/checkout` row & `postgres.pool.acquire` span → Logs `trace_id = cartlane-checkout` filter, pool timeout log evidence, and reverse `Trace` link.
- Excludes Uptime, Status pages, and account/billing sidebar distractions; Scout and write mutations report clearly that they are unavailable in the static demo.


## Guided investigation behavior

The guide highlights the actual deployment marker (and its native release popover),
Error traces link, checkout row and pool span. Selecting the pool span unlocks the
Logs instructions; committing the exact Trace ID equals filter reveals the matching
pool log. Completion stays beside the message rather than scrolling away from the
evidence. Mobile visitors can read the comparison charts before scrolling to Error
traces. Dismiss allows free navigation; Guide resets progress and returns to Overview.
Browser history remains normal product navigation.

Before accepting UI changes, exercise this path in a browser at desktop and 390px:
open the marker and release, Error traces, checkout, pool span, Logs; build the real
Trace ID equals cartlane-checkout filter, open the pool timeout, then check Back,
dismiss, free navigation and Guide restart. Confirm the callout and target are both
visible, filters do not overlap sort/time controls, and the timeout message remains
visible on completion. Fixture contract tests do not replace these browser checks.
