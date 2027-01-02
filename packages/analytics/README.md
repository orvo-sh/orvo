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

For Orvo Cloud, set `PUBLIC_POSTHOG_HOST` and `VITE_POSTHOG_HOST` to
`https://f.orvo.sh` for ingestion. Set `PUBLIC_POSTHOG_UI_HOST` and
`VITE_POSTHOG_UI_HOST` to `https://eu.posthog.com` for PostHog links. The site
and demo read these at build time. For direct ingestion, the UI host is optional.

`init` initializes `posthog-js` with standard SDK defaults (`defaults: '2026-01-30'`)
and `capture_pageview: 'history_change'` for SvelteKit SPA navigation. `track`
forwards events and properties directly to `posthog.capture`.
