# Orvo analytics

Thin wrapper around [`posthog-js`](https://posthog.com/docs/libraries/js) for the
marketing site, app, and interactive demo. Analytics is off by default, and Orvo ships no project
token or host: each deployment supplies its own.

## Configuration

| Surface                  | Variables (all required to enable)                                                   |
| ------------------------ | ------------------------------------------------------------------------------------ |
| Marketing site (build)   | `VITE_POSTHOG_ENABLED=true`, `VITE_POSTHOG_PROJECT_TOKEN`, `VITE_POSTHOG_HOST`       |
| Interactive demo (build) | `VITE_POSTHOG_ENABLED=true`, `VITE_POSTHOG_PROJECT_TOKEN`, `VITE_POSTHOG_HOST`       |
| App (runtime public env) | `PUBLIC_POSTHOG_ENABLED=true`, `PUBLIC_POSTHOG_PROJECT_TOKEN`, `PUBLIC_POSTHOG_HOST` |

`init` initializes `posthog-js` with standard SDK defaults (`defaults: '2026-01-30'`)
and `capture_pageview: 'history_change'` for SvelteKit SPA navigation. `track`
forwards events and properties directly to `posthog.capture`.
