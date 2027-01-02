---
title: Environment variables
seoTitle: Environment variables reference
description: Client SDK, Orvo Agent, and self-hosted app and ingest environment variables.
updated: 2027-01-02
order: 2
previous: reference/api
next: reference/limits
---

# Environment variables

Use these environment variables when configuring OpenTelemetry SDKs, Orvo Agent, or self-hosted Orvo app and ingest services. Keep secrets out of source control.

## Client SDKs & CI/CD

| Variable | Example / default | Purpose |
| --- | --- | --- |
| `OTEL_EXPORTER_OTLP_PROTOCOL` | `http/protobuf` | Required by SDKs (such as .NET) that otherwise default to gRPC. |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | `https://ingest.orvo.sh` | Base OTLP HTTP endpoint for traces, logs, and metrics. |
| `OTEL_EXPORTER_OTLP_HEADERS` | `Authorization=Bearer YOUR_INGESTION_KEY` | Authentication header sent to Orvo ingest. |
| `OTEL_SERVICE_NAME` | `checkout-api` | Sets OpenTelemetry `service.name`. |
| `OTEL_RESOURCE_ATTRIBUTES` | `deployment.environment.name=production,service.version=<sha>` | Sets environment and running release version across signals. |
| `ORVO_INGESTION_KEY` | `ing_...` | Conventional secret variable used by the Collector (`otlphttp/orvo`) and GitHub Actions. |

## Orvo Agent (`apps/agent`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `ORVO_OTLP_ENDPOINT` | — | OTLP HTTP endpoint used by `orvo-agentctl dev` and generated agent configs. |
| `ORVO_INGESTION_KEY` | — | Host ingestion key used by `orvo-agentctl dev` and `credentials.env`. |
| `ORVO_ENVIRONMENT` | `development` | Default environment for `orvo-agentctl dev`. |
| `ORVO_CONTROL_URL` | `https://app.orvo.sh` | Control-plane URL used by `orvo-agentctl enroll`. |
| `ORVO_AGENT_HOST_ID` | *(machine-id)* | Overrides automatic `/etc/machine-id` host ID detection. |
| `ORVO_AGENT_RELEASE_BASE_URL` | `https://github.com/orvo-sh/orvo/releases/download` | Custom download base URL for `orvo-agentctl upgrade`. |
| `ORVO_AGENT_RELEASES_API_URL` | `https://api.github.com/repos/orvo-sh/orvo/releases?per_page=30` | Custom releases index URL for `orvo-agentctl upgrade`. |

Generated `/etc/orvo-agent/credentials.env` and systemd units also populate `ORVO_AGENT_ID`, `ORVO_HOST_ID`, `ORVO_HOST_NAME`, `ORVO_OS_TYPE`, `ORVO_HOST_ARCH`, `ORVO_AGENT_VERSION`, and `ORVO_AGENT_STATE_DIR`.

## Docker Compose (self-hosting)

These go in the `.env` file next to `compose.yaml`. All of them are optional. See [Self-host Orvo](/docs/getting-started/self-hosting) for how to use them.

| Variable | Default | Purpose |
| --- | --- | --- |
| `ORVO_DOMAIN` | — | Hostname for the dashboard and ingest. Sets both public URLs to `https://`. |
| `COMPOSE_PROFILES` | — | Set to `https` to serve `ORVO_DOMAIN` with automatic certificates. |
| `ORIGIN`, `INGEST_BASE_URL` | `http://localhost:3000`, `http://localhost:4318` | Public URLs when you use your own proxy or a local network instead of `ORVO_DOMAIN`. |
| `APP_PORT`, `INGEST_PORT` | `3000`, `4318` | Ports on the server. |
| `APP_BIND_ADDRESS`, `INGEST_BIND_ADDRESS` | `127.0.0.1` | Addresses those ports listen on. |
| `ORVO_VERSION` | `latest` | Image version to run. |
| `ORVO_ALLOW_SIGNUP` | `false` | `true` lets people create accounts without an invitation. |
| `SELF_HOSTED_RETENTION_DAYS` | `30` | Days to keep new logs, traces, and metrics. |
| `SELF_HOSTED_SCOUT_CREDITS` | `1000` | Scout credits for each organization per calendar month. |
| `POSTGRES_PASSWORD`, `CLICKHOUSE_PASSWORD`, `NATS_PASSWORD`, `ENCRYPTION_SECRET`, `BETTER_AUTH_SECRET` | *(generated)* | Set your own only before the first start. |

Email, Scout, uploads, GitHub, and Slack use the variables listed below.

## Orvo App (self-hosting)

### Core runtime & storage

| Variable | Example / default | Purpose |
| --- | --- | --- |
| `POSTGRES_URL` | `postgresql://postgres:password@localhost:5432/orvo` | Postgres connection string. |
| `CLICKHOUSE_URL` | `http://default:password@localhost:8123/default` | ClickHouse HTTP connection URL. |
| `ORIGIN` | `https://app.orvo.sh` | Public base URL for auth callbacks, Slack links, and incident URLs. |
| `INGEST_BASE_URL` | `https://ingest.orvo.sh` | Public ingest URL shown in onboarding and agent enrollment commands. |
| `ENCRYPTION_SECRET` | `openssl rand -hex 32` | Encrypts stored secrets (such as webhook headers and Slack tokens). Required; the app refuses to start with fewer than 32 characters. |
| `BETTER_AUTH_SECRET` | *(falls back to `ENCRYPTION_SECRET`)* | Session signing secret for Better Auth. When set, it must also be at least 32 characters. |
| `SMTP_URL` | `smtp://user:password@host:587` | Sends email through an SMTP server. Use `smtps://` for port `465`. Self-hosting only. |
| `RESEND_API_KEY` | `re_...` | Sends email through Resend. Set this or `SMTP_URL`, not both. |
| `EMAIL_FROM` | `"Orvo <alerts@example.com>"` | Sender for self-hosted email. Required with `SMTP_URL` or `RESEND_API_KEY`. |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET_NAME`, `CDN_BASE_URL` | — | Optional S3-compatible upload storage for Scout attachments and avatars. |
| `MODE` | — | Set to `test` only in test environments to disable auth rate limiting. |

### Optional integrations, billing, Scout & self-telemetry

| Variable | Default / example | Purpose |
| --- | --- | --- |
| `OPENAI_API_KEY` | `sk-...` | Enables Scout AI and natural-language Find navigation. |
| `OPENAI_MODEL` | `gpt-6-luna` | OpenAI Responses API model used by Scout. |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | — | Optional GitHub OAuth sign-in. |
| `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, `SLACK_SIGNING_SECRET` | — | Optional Slack OAuth, Events, and Interactivity integration. |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRO_PRICE_ID`, `STRIPE_INGEST_OVERAGE_PRICE_ID`, `STRIPE_SCOUT_OVERAGE_PRICE_ID` | — | Optional Stripe billing and usage overage metering. Setting `STRIPE_SECRET_KEY` requires the other four; the app refuses to start without them. |
| `OTEL_ENDPOINT`, `OTEL_INGESTION_KEY`, `ORVO_BUILD_SHA` | — | Optional OTLP HTTP self-telemetry for the app server. |
| `OTEL_TRACES_SAMPLER`, `OTEL_TRACES_SAMPLER_ARG` | `parentbased_always_on`, `1` | Head sampling configuration for app self-telemetry. |
| `PUBLIC_POSTHOG_ENABLED`, `PUBLIC_POSTHOG_PROJECT_TOKEN`, `PUBLIC_POSTHOG_HOST` | — | Optional PostHog product analytics. Off unless enabled with your own project token and host; no project is bundled. |
| `PUBLIC_POSTHOG_UI_HOST` | `https://eu.posthog.com` (EU Cloud example) | PostHog dashboard URL for links and toolbar when `PUBLIC_POSTHOG_HOST` points to a reverse proxy. |

## Orvo Ingest (self-hosting)

| Variable | Default | Purpose |
| --- | --- | --- |
| `POSTGRES_URL` | *(required)* | Postgres connection string for key/billing/heartbeat lookup. |
| `CLICKHOUSE_URL` | *(required)* | ClickHouse connection string for telemetry writes. |
| `ENVIRONMENT` | `development` | Deployment environment label for ingest logs/self-telemetry. |
| `INGEST_HTTP_HOST` | `0.0.0.0` | HTTP bind host. |
| `INGEST_HTTP_PORT` | `4318` | HTTP listen port. |
| `INGEST_WORKER_FLUSH_INTERVAL` | `5s` | Batch flush interval to ClickHouse. |
| `INGEST_WORKER_LOGS_BATCH_SIZE`, `INGEST_WORKER_TRACES_BATCH_SIZE`, `INGEST_WORKER_METRICS_BATCH_SIZE`, `INGEST_WORKER_HEARTBEAT_BATCH_SIZE` | `1000` (`500` heartbeats) | Max records per batch flush. |
| `INGEST_WORKER_MAX_QUEUE_SIZE` | `10000` | In-memory queue capacity per signal before returning `503 queue_unavailable`. |
| `ORIGIN`, `INGEST_BASE_URL` | `http://localhost:5173`, `http://localhost:4318` | Used to build incident and ping URLs in heartbeat recovery webhook/email payloads. |
| `ORVO_BUILD_SHA`, `OTEL_ENDPOINT`, `OTEL_INGESTION_KEY` | `""` | Optional ingest self-telemetry release tag and OTLP destination. |

## Next steps

- [API](/docs/reference/api): Endpoints and authentication for ingest services.
- [Self-host Orvo](/docs/getting-started/self-hosting): Run the app and ingest services on your own server.
- [Send your first telemetry](/docs/getting-started/send-your-first-telemetry): Set client SDK environment variables.
- [Slack](/docs/integrations/slack): Configure `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, and `SLACK_SIGNING_SECRET`.
