# Orvo analytics

Manual, anonymous PostHog events on the marketing site and app, sent with
[`posthog-js`](https://posthog.com/docs/libraries/js). Both surfaces may share
one PostHog project and supply their own hostname. Analytics is off by default,
and Orvo ships no project token or host: each deployment supplies its own.

## Enablement

Confirm privacy disclosures and any consent requirements, then configure the
PostHog project and the surfaces:

1. In the PostHog project settings, enable **cookieless server hash mode**.
   PostHog drops cookieless events from projects without it. Review the
   project's IP and GeoIP handling and data retention at the same time.
2. Set each surface's variables. The SDK is not downloaded or loaded until
   its own flag is `true` and the token (`phc_…`) and HTTPS host are valid.

| Surface                  | Variables (all required to enable)                                                   |
| ------------------------ | ------------------------------------------------------------------------------------ |
| Marketing site (build)   | `VITE_POSTHOG_ENABLED=true`, `VITE_POSTHOG_PROJECT_TOKEN`, `VITE_POSTHOG_HOST`       |
| App (runtime public env) | `PUBLIC_POSTHOG_ENABLED=true`, `PUBLIC_POSTHOG_PROJECT_TOKEN`, `PUBLIC_POSTHOG_HOST` |

Hosted Orvo's values live in the private deployment configuration. Shared
reporting does not join anonymous visits on the two hostnames into one user.

## Collection contract

The client runs in `cookieless_mode: 'always'` with memory-only persistence
and person profiles off. Autocapture, automatic pageviews and page leaves,
session recording, heatmaps, surveys, exception and performance capture,
remote configuration (`/flags`), and external script loading are disabled.
A `before_send` hook drops every event Orvo did not send explicitly, removes
`$set`/`$set_once`, and keeps only an allowlist of SDK properties needed for
cookieless ingestion and coarse client context (token, sentinel distinct ID,
library, timestamp, timezone, user agent, browser, OS, device type). It
replaces the URL, host, and path with a fixed page bucket, so live paths,
resource IDs, query strings, referrers, and titles never leave the browser.

Send fixed page buckets and reviewed enum-only properties. Never send account
or resource IDs, emails, customer content, raw URLs, credentials, or arbitrary
query values. Marketing attribution only forwards known public UTM values.
Changing the event inventory, property allowlists, or marketing UTM allowlist
requires review. `pnpm --filter @repo/analytics test` drives the real SDK and
checks the outgoing payloads and browser storage.

Backend milestones must come from committed business outcomes, not browser
redirects, polling observations, or button clicks. In particular, handle the
first accepted telemetry of each signal and the first successful paid
subscription separately at their authoritative write boundaries.
