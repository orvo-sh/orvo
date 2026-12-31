# Orvo

Orvo is an observability platform built as a Turborepo monorepo. Orvo ingests logs, traces, and metrics via OpenTelemetry, stores them in ClickHouse, and provides a SvelteKit dashboard for exploration, alerting, and insights.

[![Orvo product roadmap](https://feedback.orvo.sh/roadmap.svg)](https://feedback.orvo.sh/roadmap)

## Apps

| App             | Description                                                                        | Runtime             |
| --------------- | ---------------------------------------------------------------------------------- | ------------------- |
| `app`           | Main dashboard — organizations, apps, logs, traces, metrics, alerts, and incidents | SvelteKit + Node.js |
| `ingest`        | OTLP HTTP ingestion service for logs, traces, metrics, and heartbeat check-ins     | Go                  |
| `site`          | Marketing and product documentation site                                           | SvelteKit           |
| `agent`         | Host monitoring agent                                                              | Go                  |
| `uptime-prober` | Runs uptime checks from several regions and reports to ingest                      | Cloudflare Workers  |
| `status`        | Public status pages, served from snapshots in a bucket                             | Cloudflare Workers  |

## Packages

| Package                   | Description                                     |
| ------------------------- | ----------------------------------------------- |
| `@repo/components`        | Shared shadcn-svelte UI component library       |
| `@repo/db`                | Drizzle ORM schemas and PostgreSQL client       |
| `@repo/clickhouse`        | ClickHouse analytics client and migrations      |
| `@repo/logger`            | OpenTelemetry structured logging with Pino      |
| `@repo/encryption`        | Encryption utilities                            |
| `@repo/storage`           | S3-compatible object storage client             |
| `@repo/analytics`         | Shared product and site analytics               |
| `@repo/cache`             | Shared caching utilities                        |
| `@repo/utils`             | Shared utilities (ULID generation, etc.)        |
| `@repo/uptime-core`       | Uptime checks, status page snapshots, freshness |
| `@repo/eslint-config`     | Shared ESLint configuration                     |
| `@repo/typescript-config` | Shared TypeScript configuration                 |

## Tech Stack

- **Frontend:** SvelteKit 2, Svelte 5, TypeScript, Tailwind CSS v4, shadcn-svelte
- **Backend:** SvelteKit (Node.js adapter), Go
- **Databases:** PostgreSQL (Drizzle ORM), ClickHouse
- **Observability:** OpenTelemetry (OTLP ingestion, tracing, logging)
- **Auth:** Better Auth
- **Billing:** Stripe
- **Email:** Resend
- **Storage:** S3-compatible
- **Testing:** Playwright, Vitest, testcontainers
- **Build:** Turborepo, pnpm, Vite

## Prerequisites

- Node.js 22 or newer
- pnpm 10.x
- Go for `ingest` and `agent` (see their `go.mod` files)
- PostgreSQL
- ClickHouse
- NATS Server 2.12.15 with JetStream file storage
- (Optional) S3-compatible storage, Stripe, Resend

## Getting Started

### Self-hosting (experimental)

Self-hosting is experimental and requires manual environment configuration. The
[self-hosting guide](docs/SELF_HOSTING.md) covers Docker Compose, required secrets,
Resend email setup, optional integrations, migrations, backups, and upgrades.

The Compose stack runs the dashboard, ingest API, telemetry writer, NATS JetStream,
PostgreSQL, and ClickHouse. Set all
required values in the root `.env` before starting it. Self-hosted mode does not
require Stripe; operators manage telemetry retention and optional Scout allowances.
The local development examples below are separate from this production setup.

### Local development

Install dependencies:

```sh
pnpm install --frozen-lockfile
```

Copy the local environment examples. Set the same PostgreSQL and ClickHouse
URLs in both files. Set `ORIGIN` to the URL your browser and MCP client use,
and `INGEST_BASE_URL` to your ingest endpoint. Generate a local
`ENCRYPTION_SECRET` with `openssl rand -hex 32`.

```sh
cp apps/app/.env.example apps/app/.env
cp apps/ingest/.env.example apps/ingest/.env
```

After applying the database migrations below, start a durable local broker:

```sh
docker run --name orvo-nats -d -p 127.0.0.1:4222:4222 \
  -v orvo-nats:/data \
  -v "$PWD/apps/ingest/config/nats.local.conf:/etc/nats/nats.conf:ro" \
  nats:2.12.15-alpine -c /etc/nats/nats.conf
```

Provision the stream and shared consumer explicitly, then start both services:

```sh
(cd apps/ingest && make provision) # Once, and after queue configuration changes
pnpm dev                      # App and site, or use --filter app / --filter site
(cd apps/ingest && make run-writer) # Telemetry writer in a separate terminal
(cd apps/ingest && make run)   # Go ingest in a separate terminal
```

The host agent source lives in [`apps/agent`](apps/agent). See its README for
build, test, and release instructions.

Build all apps and packages:

```sh
pnpm build
```

Run type checks:

```sh
pnpm check-types
```

Run tests:

```sh
pnpm test
```

## CI and releases

Pull requests run the relevant project checks. Passing builds on `main` publish
app, ingest, and telemetry-writer images tagged with the tested commit SHA. Agent releases use their
own version tags. Deployment configuration for the hosted Orvo service is
maintained separately and is not required for local development.

## Database

The `app` package provides shortcuts for database operations:

```sh
# Push schema changes (development)
pnpm --filter app db:push

# Generate migrations
pnpm --filter app db:generate

# Apply both sets of migrations from the local app environment
(
  set -a; . apps/app/.env; set +a
  pnpm db:migrate
  pnpm --filter @repo/clickhouse db:migrate
)

# Open Drizzle Studio
pnpm --filter app db:studio
```

## Engineering guides

- [Repository rules](AGENTS.md)
- [Code conventions](docs/CODE.md)
- [Design](docs/DESIGN.md)
- [Infrastructure and operations](docs/INFRA.md)
- [Testing](docs/TESTING.md)

## Project structure

- [`apps/app`](apps/app): observability dashboard and API
- [`apps/ingest`](apps/ingest): Go ingestion service
- [`apps/site`](apps/site): website and product documentation
- [`apps/agent`](apps/agent): host monitoring agent
- [`packages/`](packages): shared UI, database schemas and migrations, and workspace libraries

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) to get started. The
[public roadmap](https://feedback.orvo.sh/roadmap) tracks product work.
For vulnerabilities, follow [SECURITY.md](SECURITY.md).

## License

Orvo is licensed under the [GNU Affero General Public License v3.0](LICENSE).
