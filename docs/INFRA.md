# Running Orvo

The app and telemetry writer share PostgreSQL and ClickHouse. The ingest API uses
PostgreSQL and NATS JetStream; it does not connect to ClickHouse. The repo owns the product
Dockerfiles and health/readiness endpoints, local setup, schemas, and migrations.
The hosted Orvo service is operated separately. Its deployment configuration,
credentials, and runbooks do not belong in this repository.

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

A push to `main` runs App Tests before publishing app, ingest, and telemetry-writer images tagged by
commit SHA. Publishing images does not deploy production.

The site builds from [`apps/site`](../apps/site), with its shared UI in
[`packages/components`](../packages/components). The host agent builds from
[`apps/agent`](../apps/agent) and has its own release workflow.

## Telemetry delivery

The two Go entry points share packages in `apps/ingest`: `cmd/ingest` serves
HTTP and `cmd/telemetry-writer` drains the queue. Deploy them independently from
the same tested revision. See [telemetry delivery](TELEMETRY.md) for the delivery
contract, failure behavior, and scaling requirements.
