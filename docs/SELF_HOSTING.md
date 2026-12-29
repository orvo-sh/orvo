# Self-hosting Orvo (experimental)

Orvo supports an experimental, manually configured single-server installation.
The same application and ingest code run in hosted and self-hosted deployments.
The root Compose file builds from your checkout and starts PostgreSQL, ClickHouse,
NATS,
one-shot migration and queue provisioning services, the dashboard, ingest API,
and telemetry writer. NATS JetStream durably queues telemetry between ingest and
the writer. It does not start the
marketing site or host agent. Docker builds download dependencies and base images;
allow for this on metered connections.

## Requirements

- Docker Engine or Docker Desktop with Docker Compose v2.
- A Resend account with a verified sender domain. SMTP is not implemented yet.
- Persistent disk space for both databases and a backup destination.
- For public access, hostnames and an HTTPS reverse proxy you operate.

This experimental path has not yet passed a complete fresh-install or upgrade
acceptance run. Validate it with disposable data before relying on it.

## Configure and start

From the repository root:

```sh
cp .env.example .env
```

Edit `.env` and fill every required value:

| Variable              | Value                                                                                                          |
| --------------------- | -------------------------------------------------------------------------------------------------------------- |
| `POSTGRES_PASSWORD`   | A new URL-safe database password; generate with `openssl rand -hex 24`.                                        |
| `NATS_PASSWORD`       | A separate password for the private NATS broker.                                                               |
| `CLICKHOUSE_PASSWORD` | A separate URL-safe database password.                                                                         |
| `ENCRYPTION_SECRET`   | Generate with `openssl rand -hex 32`; keep it across restarts and upgrades.                                    |
| `BETTER_AUTH_SECRET`  | Generate a separate secret with `openssl rand -hex 32`.                                                        |
| `ORIGIN`              | Browser-facing dashboard URL, initially `http://localhost:3000`.                                               |
| `INGEST_BASE_URL`     | Client-facing ingest URL, initially `http://localhost:4318`.                                                   |
| `RESEND_API_KEY`      | Your Resend API key.                                                                                           |
| `EMAIL_FROM`          | Sender using your verified domain, e.g. `Orvo <alerts@example.com>`. Quote values containing spaces in `.env`. |

Generate each password and secret independently. Hex database passwords avoid URL
escaping and Compose interpolation issues. Keep `.env` private; it is gitignored.
Compose supplies internal database URLs. The root `.env` is for Compose; it is
separate from the per-service `.env` files used during local development.

```sh
docker compose config --quiet
docker compose up -d --build
docker compose ps -a
docker compose logs --tail=100 migrate app ingest
```

Both databases and NATS must become healthy. The database migration and queue
provisioning services must exit successfully before ingest and the writer start. The migration image includes the existing
ordered PostgreSQL and ClickHouse migration tools. A failed migration blocks
startup; inspect it before retrying. Only run one migration job at a time. Queue provisioning uses the repository
stream/consumer configuration: file storage, one replica, and a 1 GiB backlog limit.
The broker persists to a named volume with `sync_interval: always`.

Open `http://localhost:3000`, register an account, and verify your email. Use the
existing organization/app onboarding flow and copy the generated ingestion key
into your OpenTelemetry exporter. Logs, traces, and metrics use port 4318. Email
verification, invitations, password resets, and email notifications use Resend.
There is no separate installation administrator account or setup wizard.

Verify dashboard `/health`, ingest `/ready`, and the telemetry writer health status
in `docker compose ps`. These endpoints are not a complete
write/read acceptance test. Send representative telemetry and check that it appears
in the dashboard before relying on the installation.

## Deployment behavior

Compose sets `ORVO_DEPLOYMENT=self-hosted` on the app, ingest API, and writer.
Outside Compose, set it explicitly on all three. The default is `cloud`; unknown values fail startup.

- Stripe clients, billing workers, and subscription management are disabled in the
  self-hosted app, even if Stripe credentials are present. No fake subscription is
  created. Ingest and heartbeat processing do not require subscription state.
- Telemetry ingestion has no subscription quota or SaaS usage metering. Existing
  authentication, app access, deletion checks, payload limits, and bounded queues
  still apply. Operators must monitor disk space and capacity.
- `SELF_HOSTED_RETENTION_DAYS` defaults to 30 and accepts 1–3650. It applies to
  newly ingested logs, traces, and metrics. Existing expiration timestamps do not
  change when this setting changes. Heartbeat history follows its existing schema.
- `SELF_HOSTED_SCOUT_CREDITS` defaults to 1000 per organization per UTC calendar
  month. Zero denies new Scout runs. Allowances are created lazily and renewed on
  use after expiry; an active run delays renewal until its lease ends. A changed
  allowance takes effect at the next renewal. No paid overages are enabled.
  Existing per-turn step, token, timeout, and concurrency bounds remain. Credits
  are an admission allowance, not an exact cap on your model-provider bill.

Keep the app, ingest API, and writer in the same deployment mode. Switching a hosted database to
self-hosted mode changes access and usage policy; this guide covers new standalone
installations, not migration of an existing hosted account.

## Optional integrations

Set these in the root `.env`, then recreate the app with `docker compose up -d app`:

| Feature      | Variables                                                                                                                            |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Scout        | `OPENAI_API_KEY`, `OPENAI_MODEL` (choose a model available to your account), `OPENAI_CONTEXT_TOKENS`, `OPENAI_OUTPUT_RESERVE_TOKENS` |
| Uploads      | `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET_NAME`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `CDN_BASE_URL`                             |
| GitHub login | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`                                                                                           |
| Slack        | `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, `SLACK_SIGNING_SECRET`                                                                     |

Configure OAuth callbacks and Slack events/actions against your installation's
public HTTPS URL. Storage endpoints and uploaded media must be reachable by the
browser; configure the bucket's CORS policy for your origin. These integrations
require their own provider setup. Missing credentials leave their features
unavailable; the experimental UI may still show some unavailable actions.

## Public access

Both ports bind to `127.0.0.1` by default. Put an HTTPS reverse proxy in front of
ports 3000 and 4318 and set `ORIGIN` and `INGEST_BASE_URL` to the public URLs. If
your proxy runs elsewhere, configure `APP_BIND_ADDRESS` and `INGEST_BIND_ADDRESS`
deliberately and restrict access with your firewall. The proxy must preserve the
correct host and scheme for SvelteKit origin checks.

Compose uses `INGEST_INTERNAL_URL=http://ingest:4318` for onboarding test telemetry
from the app container. Displayed exporter URLs continue to use `INGEST_BASE_URL`.
Database and broker ports are not exposed to the host. Signups use the existing public
registration flow; restrict access at your proxy if this is a private installation.

## Persistence, backups, and upgrades

Named volumes retain PostgreSQL metadata, ClickHouse telemetry, and the NATS
backlog across restarts.
`docker compose down` retains them; **`docker compose down -v` deletes them, including undelivered telemetry**.
Preserve the `.env` file and encryption secret with your protected backups. Losing
the encryption secret prevents decryption of stored integration credentials.

Back up both databases using their database-native tools and back up any external
object storage. Verify restoration in an isolated installation. A filesystem copy
of an active database volume is not a verified backup.

For an upgrade, select a reviewed commit, back up your stores, then:

```sh
docker compose stop app ingest telemetry-writer
docker compose build
docker compose up -d --force-recreate
docker compose ps -a
```

Verify migrations, both health endpoints, old telemetry reads, and a new telemetry
write/read. Reverting only the application image may not undo schema changes;
restore compatible database backups if rollback requires it. Images are built for
the local machine, so this setup does not depend on the hosted registry's currently
ARM64-only image publishing workflow.

## Current limits

This is a single-server starting point with manual secrets, TLS, backups, and
capacity management. It does not provide high availability. Ingest returns OTLP HTTP 200 after
JetStream confirms durable publication; ClickHouse visibility is asynchronous.
Writers retry pending deliveries and retain receipt-based duplicate protection.
A single broker disk failure can still lose accepted telemetry; preserve the NATS
volume and monitor queue capacity. See [telemetry delivery](TELEMETRY.md). A complete installation test covering signup/email, ingestion, queries,
alerts, restart, and upgrade remains required before removing the experimental
label. See [runtime operations](INFRA.md) for worker and recovery behavior.
