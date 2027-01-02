---
title: Self-host Orvo
seoTitle: Self-host Orvo with Docker Compose
description: Run Orvo on your own server with one Docker Compose file, then add HTTPS, email, and integrations when you need them.
updated: 2027-01-02
order: 5
previous: getting-started/your-first-investigation
next: concepts/telemetry
---

# Self-host Orvo

Run Orvo on your own server with one file and one command. You get the same dashboard and ingest service as Orvo Cloud, with no subscription or ingest quota, and your telemetry stays in databases you control.

## Start Orvo

You need Docker Engine or Docker Desktop with **Docker Compose 2.24 or newer**. You do not need to clone the repository or write any configuration.

```bash
mkdir orvo && cd orvo
curl -fsSLO https://raw.githubusercontent.com/orvo-sh/orvo/main/compose.yaml
docker compose up -d
```

Open `http://localhost:3000` and create your account. The first account sets up Orvo; after that, people need an invitation from you.

Orvo generates its own passwords and encryption keys the first time it starts and keeps them in a Docker volume called `config`.

## Send telemetry

Create an app and follow the setup shown on its home page. It already contains your ingest URL and ingestion key:

```sh
OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318
OTEL_EXPORTER_OTLP_HEADERS="Authorization=Bearer YOUR_INGESTION_KEY"
OTEL_SERVICE_NAME=checkout-api
```

Wherever these docs use `https://ingest.orvo.sh`, use your own ingest URL instead.

## Change a setting

Put settings in a file called `.env` next to `compose.yaml`, then apply them:

```bash
docker compose up -d
```

Orvo only shows features that are set up. **Settings → Features** lists what is on, and shows organization owners which variables turn on the rest.

## Put it on your domain

Point a hostname at your server, open ports `80` and `443`, and add:

```sh
ORVO_DOMAIN=orvo.example.com
COMPOSE_PROFILES=https
```

Orvo gets and renews the HTTPS certificate for you. The dashboard and ingest share the hostname, so your apps send telemetry to `https://orvo.example.com`.

### Use your own proxy or a local network

Leave out the two settings above and set the URLs people and apps will use:

```sh
ORIGIN=https://orvo.example.com
INGEST_BASE_URL=https://ingest.example.com
```

By default the dashboard (`3000`) and ingest (`4318`) only accept connections from the server itself. If your proxy runs on another machine, or you want to open Orvo directly on a trusted network, also set `APP_BIND_ADDRESS=0.0.0.0` and `INGEST_BIND_ADDRESS=0.0.0.0`, and limit access with your firewall. Change the ports with `APP_PORT` and `INGEST_PORT`.

## Invite your team

Go to **Settings → Members** and invite people by email address. Without email set up, Orvo gives you a link to send them yourself.

To let anyone who can reach the dashboard create an account, set `ORVO_ALLOW_SIGNUP=true`.

## Add optional features

| Feature | Variables |
| --- | --- |
| Email through any SMTP server | `SMTP_URL`, `EMAIL_FROM` |
| Email through [Resend](https://resend.com) | `RESEND_API_KEY`, `EMAIL_FROM` |
| Scout | `OPENAI_API_KEY`, and optionally `OPENAI_MODEL` |
| File uploads | `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET_NAME`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `CDN_BASE_URL` |
| GitHub sign-in | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` |
| Slack | `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, `SLACK_SIGNING_SECRET` |

- **Email** adds address verification, invitation emails, password resets, and email alerts. Example: `SMTP_URL=smtp://user:password@smtp.example.com:587` and `EMAIL_FROM="Orvo <alerts@example.com>"`. Use `smtps://` for port `465`.
- **Uploads** need storage that browsers can reach and that allows your dashboard's origin through CORS.
- **GitHub sign-in** uses the callback URL `https://YOUR_ORVO_ORIGIN/api/auth/callback/github`.
- **Slack** needs a public HTTPS URL. See [Slack](/docs/integrations/slack) for the full setup.

If a feature is only partly configured, Orvo does not start, and the log names the variable that is missing.

Uptime checks and public status pages are available on Orvo Cloud only.

## Retention and Scout credits

| Variable | Default | Purpose |
| --- | --- | --- |
| `SELF_HOSTED_RETENTION_DAYS` | `30` | Days to keep logs, traces, and metrics, from `1` to `3650`. Changes apply to new telemetry only. |
| `SELF_HOSTED_SCOUT_CREDITS` | `1000` | Scout credits for each organization per calendar month (UTC). `0` turns Scout off. |

Scout credits limit how much Scout runs. They are not an exact cap on your OpenAI bill.

## Reset a password without email

Run this on the server, then open the link it prints. It works once, for one hour:

```bash
docker compose exec app node selfhost/reset-password.mjs you@example.com
```

## Back up your data

Orvo runs on a single server, so backups are your way back from a lost disk. Save three things, and test a restore before you rely on it:

- **Postgres** holds your accounts and settings:

```bash
docker compose exec -T postgres pg_dump -U orvo -Fc orvo > orvo-postgres.dump
```

- **ClickHouse** holds your telemetry. Back it up with [ClickHouse's own backup tools](https://clickhouse.com/docs/operations/backup).
- **The `config` volume** holds your encryption key. Without it, Orvo cannot read saved credentials such as Slack tokens and webhook headers:

```bash
docker compose cp app:/config ./orvo-config
```

Keep that folder private, and keep your `.env` file with it.

:::info
`docker compose down` keeps your data. `docker compose down -v` permanently deletes it, including your encryption key and telemetry still waiting to be written.
:::

## Upgrade

Back up first, then get the newest images:

```bash
docker compose pull
docker compose up -d
```

Database migrations run automatically. Going back to an older version may also mean restoring your backup, because migrations are not reversed. To choose when you move between versions, set `ORVO_VERSION` to a release.

### From an installation built from source

If you already run Orvo from a clone of the repository, keep your `.env` file and run `git pull` before the two commands above. Orvo keeps using your existing passwords, keys, and data. New accounts now need an invitation unless you set `ORVO_ALLOW_SIGNUP=true`.

## Fix a start that fails

Check which service stopped and read its log:

```bash
docker compose ps -a
```

```bash
docker compose logs --tail=100 init migrate app ingest
```

`init`, `migrate`, and `queue-provision` are meant to exit with code `0`. Every other service should be running.

## Next steps

- [Verify your setup](/docs/getting-started/verify-your-setup): Check that traces, logs, and metrics are arriving.
- [Environment variables](/docs/reference/environment-variables): Settings for the app and ingest services.
- [OpenTelemetry overview](/docs/opentelemetry/overview): Instrument your apps in any supported language.
