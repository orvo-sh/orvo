# Orvo analytics

Manual Umami tracking on the marketing site and app. They share one Umami
Cloud website property and supply their own hostname. Its website ID is
public; no analytics API token is used or exposed. Analytics is off by default.

## Enablement

Confirm the Cloud analytics storage region, verify privacy disclosures and any
consent requirements before turning tracking on, and then configure:

| Surface                                       | Enable                    | Optional overrides                                   |
| --------------------------------------------- | ------------------------- | ---------------------------------------------------- |
| Marketing site (Cloudflare build variables)   | VITE_UMAMI_ENABLED=true   | VITE_UMAMI_SCRIPT_URL, VITE_UMAMI_SITE_WEBSITE_ID    |
| Cloud app (GitHub prod environment variables) | PUBLIC_UMAMI_ENABLED=true | PUBLIC_UMAMI_SCRIPT_URL, PUBLIC_UMAMI_APP_WEBSITE_ID |

Neither surface loads the script until its own flag is set. Verify the
approved collector host before overriding the HTTPS script URL. Shared
reporting does not make anonymous visits on the two hostnames one user session.

## Collection contract

Automatic tracking, session identification, and replay are not used. Send
fixed page buckets and reviewed enum-only properties. Never send account or
resource IDs, emails, customer content, raw URLs, credentials, or arbitrary
query values. Marketing attribution only forwards known public UTM values.
Changing the event inventory or marketing UTM allowlist requires review.

Backend milestones must come from committed business outcomes, not browser
redirects, polling observations, or button clicks. In particular, handle the
first accepted telemetry of each signal and the first successful paid
subscription separately at their authoritative write boundaries.
