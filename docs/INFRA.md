# Running Orvo

The app and telemetry writer share PostgreSQL and ClickHouse. The ingest API uses
PostgreSQL and NATS JetStream; it does not connect to ClickHouse. The repo owns the product
Dockerfiles and health/readiness endpoints, local setup, schemas, and migrations.
The hosted Orvo service is operated separately. Its deployment configuration,
credentials, and runbooks do not belong in this repository.

Self-hosted installations use the root `compose.yaml` and the
[self-hosting guide](https://orvo.sh/docs/getting-started/self-hosting). People download `compose.yaml` on its
own, so it must work without other files from this repository or any configuration. The one-shot
`init` service (`apps/app/selfhost`) generates secrets into the `config` volume and works out the
public URLs; services read them through `NAME_FILE` variables. A value set in `.env` wins over a
generated one, and `init` refuses to replace a secret that is already in use. The app image also
applies both migration histories. Optional features are derived from configuration in
`apps/app/src/lib/server/capabilities.ts`; hide UI through it and keep enforcing the rule on the
server. `compose.build.yaml` runs the same stack from a checkout. The per-service examples below
are for development.

## Local setup

Use the environment examples in `apps/app` and `apps/ingest`. Set database URLs
and generate a local app encryption secret. Set `ORIGIN` to the URL your browser
and MCP client use, and `INGEST_BASE_URL` to your ingest endpoint. Do not put
hosted credentials in the source repo.

Run the PostgreSQL and ClickHouse migrations and explicit JetStream provisioning
(`make provision` in `apps/ingest`) before starting the services.
Back up both stores before an upgrade; verify app `/health` and ingest `/ready`
afterward. Keep the original ordered migration history for existing databases.

## Release boundary

Publishing or unpublishing a status page updates its snapshot and routes in the
configured status bucket before the request completes. If storage is unavailable,
the saved visibility remains pending and the minute worker retries. The minute
worker also refreshes monitor state and publication heartbeats. Public errors are
not cached, and route lookups revalidate against R2 so a previously missing or
unpublished address can open immediately after publishing.

A push to `main` runs App Tests, then builds app, ingest, and telemetry-writer images for amd64 and
arm64. On each architecture, `compose.yaml` is started on its own and a browser takes it from sign-up
to stored telemetry. Only then are the commit SHA and `latest` tags published. A `vX.Y.Z` tag goes
through the same build and install test and publishes `X.Y.Z`; tag only commits that passed on `main`.
Publishing images does not deploy production, but `latest` is what self-hosted installations pull.

The site builds from [`apps/site`](../apps/site), with its shared UI in
[`packages/components`](../packages/components). The interactive demo builds
from [`apps/demo`](../apps/demo) to static files in `dist`. The host agent builds from
[`apps/agent`](../apps/agent) and has its own release workflow.

## Telemetry delivery

The two Go entry points share packages in `apps/ingest`: `cmd/ingest` serves
HTTP and `cmd/telemetry-writer` drains the queue. Deploy them independently from
the same tested revision. See [telemetry delivery](TELEMETRY.md) for the delivery
contract, failure behavior, and scaling requirements.

## Recoverable cleanup and worker ownership

App and organization deletion first commits `deletion_requested_at` and the
requesting user ID. Pending apps are unavailable to app access checks and ingest;
cleanup is irreversible once accepted. A failed ClickHouse or billing operation
leaves this marker intact. The `resource-deletions` worker resumes pending work
every minute, including after a process restart. Apply the Postgres migrations
before starting the updated app and ingest together.

Alert evaluations fence state changes with their lease token. Notification
workers claim one delivery at a time; expired claims become eligible again.
External delivery remains at least once: a crash after the provider accepts a
notification and before its database acknowledgement can still cause a retry.

Scout serializes model runs per organization using an expiring database lease.
Chat stops at model-step boundaries when its admitted credit allowance is used;
one in-flight model step can exceed that allowance. Each step uses the configured Scout output
reserve, each turn has at most 12 steps, and a turn uses the configured run timeout.
This is a bounded admission policy, not an exact provider-spend cap. Navigation
receipts settle once under the usage lock and cannot charge beyond the remaining
allowance. Failed or abandoned navigation requests do not charge usage.
