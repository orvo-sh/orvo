---
title: Self-host Orvo
seoTitle: Self-host Orvo with Docker Compose
description: Run Orvo on your own server with Docker Compose, connect your apps, and handle backups and upgrades.
updated: 2026-12-31
order: 5
previous: getting-started/your-first-investigation
next: concepts/telemetry
---

# Self-host Orvo

Run Orvo on your own server with Docker Compose. You get the same dashboard and ingest service as Orvo Cloud, with no subscription or ingest quota, and your telemetry stays in databases you control.

:::info
Self-hosting is experimental. It runs on a single server without high availability, and you manage HTTPS, backups, and disk space yourself.
:::

## Prerequisites

- Docker Engine or Docker Desktop with **Docker Compose v2**.
- A [Resend](https://resend.com) account with a verified sender domain. Orvo uses it for email verification, invitations, password resets, and email alerts. SMTP is not supported yet.
- Persistent disk space for the databases, and somewhere to store backups.
- For access from other machines, two hostnames and an HTTPS reverse proxy.

## 1. Get the code

```bash
git clone https://github.com/orvo-sh/orvo.git
cd orvo
cp .env.example .env
```

## 2. Fill in your settings

Open `.env` and set every value below:

| Variable | Value |
| --- | --- |
| `POSTGRES_PASSWORD` | Generate with `openssl rand -hex 24`. |
| `CLICKHOUSE_PASSWORD` | Generate a separate one with `openssl rand -hex 24`. |
| `NATS_PASSWORD` | Generate a separate one with `openssl rand -hex 24`. |
| `ENCRYPTION_SECRET` | Generate with `openssl rand -hex 32`. Keep it the same across restarts and upgrades. |
| `BETTER_AUTH_SECRET` | Generate a separate one with `openssl rand -hex 32`. |
| `ORIGIN` | The dashboard URL you open in a browser. Start with `http://localhost:3000`. |
| `INGEST_BASE_URL` | The URL your apps send telemetry to. Start with `http://localhost:4318`. |
| `RESEND_API_KEY` | Your Resend API key. |
| `EMAIL_FROM` | A sender on your verified domain, in quotes: `"Orvo <alerts@example.com>"`. |

:::info
Store a copy of `ENCRYPTION_SECRET` somewhere safe. Without it, Orvo cannot read saved credentials such as Slack tokens and webhook headers.
:::

## 3. Start Orvo

```bash
docker compose up -d --build
docker compose ps -a
```

The first build downloads base images and dependencies, so it takes a while. When it finishes, `migrate` and `queue-provision` should show as exited with code `0`, and the other services should be running.

If something did not start, check its logs:

```bash
docker compose logs --tail=100 migrate app ingest
```

## 4. Create your account and send telemetry

1. Open `http://localhost:3000`, sign up, and verify your email.
2. Create your organization and app, then copy the ingestion key.
3. Point your OpenTelemetry exporter at your own ingest URL:

```sh
OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318
OTEL_EXPORTER_OTLP_HEADERS="Authorization=Bearer YOUR_INGESTION_KEY"
OTEL_SERVICE_NAME=checkout-api
```

Wherever these docs use `https://ingest.orvo.sh`, use your own ingest URL instead.

## Make it reachable from other machines

The dashboard (`3000`) and ingest (`4318`) only listen on `127.0.0.1` by default. To open them up:

1. Put an HTTPS reverse proxy in front of both ports, and make sure it passes on the original host and scheme.
2. Set `ORIGIN` and `INGEST_BASE_URL` to your public `https://` URLs.
3. If the proxy runs on another machine, set `APP_BIND_ADDRESS` and `INGEST_BIND_ADDRESS`, and limit access with your firewall.
4. Run `docker compose up -d` to apply the changes.

Anyone who can reach the dashboard can sign up. For a private installation, restrict access at your proxy.

## Retention and Scout credits

| Variable | Default | Purpose |
| --- | --- | --- |
| `SELF_HOSTED_RETENTION_DAYS` | `30` | Days to keep logs, traces, and metrics, from `1` to `3650`. Changes apply to new telemetry only. |
| `SELF_HOSTED_SCOUT_CREDITS` | `1000` | Scout credits for each organization per calendar month (UTC). `0` turns off new Scout runs. |

Scout credits limit how much Scout runs. They are not an exact cap on your OpenAI bill.

## Optional integrations

Add any of these to `.env`, then run `docker compose up -d app`:

| Feature | Variables |
| --- | --- |
| Scout | `OPENAI_API_KEY`, `OPENAI_MODEL` |
| File uploads | `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET_NAME`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `CDN_BASE_URL` |
| GitHub sign-in | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` |
| Slack | `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, `SLACK_SIGNING_SECRET` |

Slack needs your public HTTPS URL for its callbacks. See [Slack](/docs/integrations/slack) for the full setup. For uploads, your storage must be reachable from the browser and allow your dashboard's origin through CORS.

## Back up your data

Postgres holds your accounts and settings, and ClickHouse holds your telemetry. Back up both with their own backup tools, along with your `.env` file and any upload storage. Test a restore before you rely on it.

:::info
`docker compose down` keeps your data. `docker compose down -v` permanently deletes it, including telemetry still waiting to be written.
:::

## Upgrade

Back up first, then pull the new version and rebuild:

```bash
git pull
docker compose stop app ingest telemetry-writer
docker compose build
docker compose up -d --force-recreate
docker compose ps -a
```

Database migrations run automatically. Going back to an older version may also mean restoring your backup, because migrations are not reversed.

## Next steps

- [Verify your setup](/docs/getting-started/verify-your-setup): Check that traces, logs, and metrics are arriving.
- [Environment variables](/docs/reference/environment-variables): Settings for the app and ingest services.
- [OpenTelemetry overview](/docs/opentelemetry/overview): Instrument your apps in any supported language.
