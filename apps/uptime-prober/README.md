# uptime-prober

Runs Orvo's uptime checks from outside Orvo's own servers. One
[Durable Object](https://developers.cloudflare.com/durable-objects/) per region
(`PROBER_REGIONS`, default `weur,enam,apac`) wakes every 15 seconds, asks ingest
which monitors are due, runs them, and posts the results back. The app decides
whether a monitor is up or down from those results.

```
cron (every 5 min) ── ensureAlarm() ──► Prober "weur" / "enam" / "apac"
                                          │ alarm every 15 s
                                          ├─ GET  {INGEST_URL}/v1/uptime/targets  (ETag; cached)
                                          ├─ run due checks, 6 at a time
                                          └─ POST {INGEST_URL}/v1/uptime/results
```

- **Keeps working when Orvo is down.** The last target list is kept in the
  object's storage, and results ingest has not accepted are queued in SQLite
  (about a week's worth) and sent oldest first when ingest is back.
- **Knows where it ran.** Each batch records the requested region, the Cloudflare
  data center that ran it (`colo`, e.g. `FRA`) and `PROBER_VERSION`.
- **Logs one line per tick** to Workers Logs: region, colo, targets, checks,
  failures, duration, alarm lag, queue size and whether ingest answered.

The check itself (`runCheck`), the request and result schemas, and the up/down
rule live in [`@repo/uptime-core`](../../packages/uptime-core), shared with the app.

## Configuration

| Name             | Kind   | Purpose                                                       |
| ---------------- | ------ | ------------------------------------------------------------- |
| `INGEST_URL`     | var    | Ingest base URL, e.g. `https://ingest.orvo.sh`                |
| `PROBER_REGIONS` | var    | Comma-separated Durable Object location hints                 |
| `PROBER_VERSION` | var    | Build identifier recorded with every result (set at deploy)   |
| `PROBER_TOKEN`   | secret | Must equal ingest's `UPTIME_PROBER_TOKEN`                |

## Local development

```sh
cp .dev.vars.example .dev.vars        # PROBER_TOKEN=local-prober-token
pnpm --filter uptime-prober dev       # then: curl "http://localhost:8787/__scheduled"
pnpm --filter uptime-prober test
```

Ingest needs `UPTIME_PROBER_TOKEN=local-prober-token` (see `apps/ingest/.env.example`).

## Deploying your own

```sh
pnpm --filter uptime-prober exec wrangler secret put PROBER_TOKEN
pnpm --filter uptime-prober exec wrangler deploy --var INGEST_URL:https://ingest.example.com --var PROBER_VERSION:$(git rev-parse --short HEAD)
```

Durable Objects work on the Workers Free plan, but a free invocation may make
only 50 subrequests, which caps each region at roughly 40 checks per tick. Use
the Workers Paid plan beyond that.

## Observability

Every log line is a structured object with `service.name`, `service.version` (the deployed
commit) and `cloud.region`. The tick summary is one `uptime-prober: tick` line per region every
15 seconds: `warn` when ingest is unreachable, `error` when results were dropped.

`wrangler.jsonc` keeps logs and traces in Cloudflare and exports them over OTLP to the
destinations `orvo-logs` (logs) and `orvo` (traces). Create those under Workers & Pages → Observability →
Destinations before deploying, or remove the `destinations` lines. Hosted Orvo points them at its
own ingest (`/v1/logs` and `/v1/traces`).

The app watches the probers too: when a region sends no results for 5 minutes while others do,
it logs `uptime: prober region silent` as an error every minute until the region recovers.
