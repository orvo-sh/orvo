# Running Orvo

The app and ingest share PostgreSQL and ClickHouse. The repo owns the product
Dockerfiles and health/readiness endpoints, local setup, schemas, and migrations.
The hosted Orvo service is operated separately. Its deployment configuration,
credentials, and runbooks do not belong in this repository.

## Local setup

Use the environment examples in `apps/app` and `apps/ingest`. Set database URLs
and generate a local app encryption secret. Set `ORIGIN` to the URL your browser
and MCP client use, and `INGEST_BASE_URL` to your ingest endpoint. Do not put
hosted credentials in the source repo.

Run the PostgreSQL and ClickHouse migrations before starting the services.
Back up both stores before an upgrade; verify app `/health` and ingest `/ready`
afterward. Keep the original ordered migration history for existing databases.

## Release boundary

A push to `main` runs App Tests before publishing app and ingest images tagged by
commit SHA. Publishing images does not deploy production.

The site builds from [`apps/site`](../apps/site), with its shared UI in
[`packages/components`](../packages/components). The host agent builds from
[`apps/agent`](../apps/agent) and has its own release workflow.
