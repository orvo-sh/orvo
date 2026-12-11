---
title: Deployments
description: Record releases from CI/CD, inspect before/after performance comparisons, and overlay pins on charts.
order: 11
previous: product/incidents
next: product/scout
---

# Deployments

The **Deployments** page under **Monitoring → Deployments** records when your services ship so you can compare error rate, latency, and throughput before and after a rollout, overlay release pins on charts, and correlate releases with [Incidents](/docs/product/incidents).

## What data it needs

Orvo ingests deployment events from the official [Orvo Deploy Action](/docs/integrations/github) (`orvo-sh/deploy-action@v1`) or an HTTP `POST` to `https://ingest.orvo.sh/v1/deployments` authenticated with `Authorization: Bearer <INGESTION_KEY>` (maximum `64 KB` payload).

For before/after comparisons and dashboard overlays to match your telemetry, set these OpenTelemetry resource attributes to match the deployment's `service` and `environment`:

- `service.name`
- `deployment.environment.name` (falling back to `deployment.environment`)
- Optionally `deployment.version` for extra context on logs and spans

## Record a deployment

:::info
If you don't have a release tag readily available, pass the first line of the commit message as `version` (up to 128 characters) alongside `commitSha` so releases remain recognizable while debugging.
:::

### GitHub Actions

Add `orvo-sh/deploy-action@v1` using an app ingestion key (`ORVO_INGESTION_KEY`):

```yaml
- name: Record deployment in Orvo
  if: always()
  uses: orvo-sh/deploy-action@v1
  with:
    ingestion-key: ${{ secrets.ORVO_INGESTION_KEY }}
    service: checkout-api
    environment: production
    version: ${{ github.ref_name }}-${{ github.sha }}
    status: ${{ job.status == 'success' && 'success' || 'failed' }}
```

The action automatically attaches your commit SHA, commit message, repository URL, author name, GitHub avatar image, and a job-scoped `Idempotency-Key`.

### cURL and payload fields

```bash
curl -fsS -X POST "https://ingest.orvo.sh/v1/deployments" \
  -H "Authorization: Bearer YOUR_INGESTION_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: deploy-checkout-api-v2.14.3" \
  -d '{
    "service": "checkout-api",
    "environment": "production",
    "version": "v2.14.3",
    "commitSha": "9f82c1a4e7b6d5c3a2f1098e7d6c5b4a3f2e1d0c",
    "commitMessage": "fix: pool timeout on payment retries",
    "repositoryUrl": "https://github.com/acme/checkout",
    "author": "Alex Rivera",
    "authorAvatarUrl": "https://avatars.githubusercontent.com/u/12345?v=4",
    "status": "success"
  }'
```

| Field | Requirement & limits |
| --- | --- |
| `service` | Required, `1–128` characters. |
| `environment` | Required, `1–64` characters. |
| `version` | Required, `1–128` characters. |
| `status` | Optional (`in_progress`, `success`, `failed`, `rolled_back`; default `success`). |
| `commitSha` | Optional, up to `64` characters. |
| `commitMessage` | Optional, up to `1000` characters. |
| `repositoryUrl` | Optional `http://` or `https://` URL, up to `512` bytes. Commit links auto-format for GitHub, GitLab, and Bitbucket. |
| `author` | Optional, up to `128` characters. |
| `authorAvatarUrl` | Optional **`https://` only** URL, up to `512` bytes. |
| `deployedAt` | Optional RFC3339 timestamp (default server time; rejected if >`24` hours in the future). |
| `Idempotency-Key` / `idempotencyKey` | Optional, up to `255` characters (HTTP header takes precedence over JSON body). |

When `Idempotency-Key` is omitted, Orvo derives one automatically from `(service, environment, version, commitSha)`. Sending a request with an existing key updates `status` (returning `200 OK` with `"created": false` instead of `201 Created`) and fills non-empty optional metadata without altering `service`, `environment`, or `version`, letting CI/CD pipelines transition a deploy from `in_progress` to `success`, `failed`, or `rolled_back`.

## Browse deployments

Filter the list using status tabs (**All**, **Success**, **Failed**, **In progress**, **Rolled back**), **Service** and **Environment** dropdowns, and the time range picker (defaults to **All time**; click **Clear filters** to reset). Results paginate at `15` per page, auto-refresh every `10` seconds, and persist filters in the URL.

<figure>
  <img src="/docs/screenshots/product/deployments.png" alt="Deployments list showing Cartlane releases with status badges, service, environment, and author metadata" loading="lazy" />
  <figcaption>The Deployments list filtered across services, environments, statuses, and time ranges.</figcaption>
</figure>

## Inspect release impact

Open any deployment to inspect:

- **Before / after performance comparison:** Symmetric comparisons across `15m`, `30m`, `1h` (default), `6h`, and `24h` windows over `Server` (`kind = 2`) spans for **Error rate**, **p95 latency**, and **Throughput** (40 chart buckets). When a deploy is newer than the selected window, Orvo clamps both before and after windows equally to the elapsed duration and notes that the window is still collecting. If no traces match the deployment's `environment`, Orvo automatically falls back to comparing all environments for that `service` and displays a banner.
- **Explore after deployment:** Pre-filtered shortcuts into [Traces](/docs/product/traces) (`Traces` and `Error traces`) and [Logs](/docs/product/logs) scoped to the post-deploy window, `service`, and `environment`.
- **Related incidents:** Up to **10** [Incidents](/docs/product/incidents) opened between **30 minutes before and 2 hours after** `deployedAt` (prioritizing matching service names).

<figure>
  <img src="/docs/screenshots/product/deployment-detail.png" alt="Deployment detail view for v2.14.3 showing before and after Error rate, p95 latency, and Throughput charts" loading="lazy" />
  <figcaption>The deployment detail page comparing error rate, p95 latency, and throughput before and after v2.14.3.</figcaption>
</figure>

## Chart annotations

Deployments automatically appear as pins across four chart surfaces (persisted via your browser preference):

- **Overview:** `⋯ → Deployment markers`
- **Metrics:** **Deploys (`N`)** toggle button
- **Custom dashboards:** `⋯ → Deployment markers` on `traces`, `metrics`, and `logs` time-series panels
- **Deployment detail:** Always shown on the three comparison charts

Pins within 20 px cluster together using the highest-priority status color (`failed` > `rolled_back` > `in_progress` > `success`). Hover or focus any pin to see release metadata and open the deployment detail.

## Query deployments from an assistant or Find

- **Scout:** Every deployment detail page includes the header sparkle button (**Open Scout**), passing service, environment, version, status, commit SHA, and timestamp. Scout exposes `list_deployments` and `get_deployment_impact`.
- **Find (`F`):** Press `F` to search deployments across `version`, `service`, `commitSha`, `author`, and `commitMessage`, or run natural-language queries such as `"Failed production deployments this week"`.
- **Incidents:** Threshold alerts that open an incident automatically include deployments from the preceding **2 hours** in Slack, email, webhook payloads, and the incident detail page.
- **MCP:** Deployments are not currently exposed through the external [MCP server](/docs/integrations/mcp).

## Troubleshooting

- **"No deployments found."** Configure the GitHub Action or `POST /v1/deployments`, or click **Clear filters** if active filters hide older releases.
- **"No traces matched `<environment>`. This comparison includes all environments for `<service>`."** Set `deployment.environment.name` (or `deployment.environment`) on your OTel resource attributes to match the deployment's `environment` string exactly.
- **"No server traces found in this window."** Performance comparison requires `Server` (`kind = 2`) spans carrying `service.name`.
- **"The `<window>` window is still collecting."** The deployment happened more recently than the selected comparison window; pick a shorter window such as `15m` or wait for more traffic.
- **`400 malformed_payload` or `413 payload_too_large`.** Ensure `authorAvatarUrl` uses `https://`, `deployedAt` is not more than 24 hours in the future, and the JSON body is `64 KB` or smaller.

## Next steps

- [Track a deployment](/docs/guides/track-a-deployment): Set up CI/CD release tracking end to end.
- [GitHub integration](/docs/integrations/github): Configure `orvo-sh/deploy-action@v1` in workflows.
- [HTTP API reference](/docs/reference/api): Review all `POST /v1/deployments` fields and responses.
- [Incidents](/docs/product/incidents): See how recent releases surface inside active incidents.
