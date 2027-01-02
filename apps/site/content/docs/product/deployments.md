---
title: Deployments
seoTitle: Record and compare deployments
description: How to send deployments to Orvo from CI/CD, mark a release as rolled back, and compare performance before and after.
updated: 2027-01-02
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
- Optionally `service.version`, set to the deployed commit SHA or version, so Orvo can match telemetry to the release that produced it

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

### Update a deployment

Send the same `Idempotency-Key` again to change the status of a deployment you've already recorded. This marks the release above as rolled back:

```bash
curl -fsS -X POST "https://ingest.orvo.sh/v1/deployments" \
  -H "Authorization: Bearer YOUR_INGESTION_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: deploy-checkout-api-v2.14.3" \
  -d '{
    "service": "checkout-api",
    "environment": "production",
    "version": "v2.14.3",
    "status": "rolled_back"
  }'
```

For a rollout that takes a while, send `in_progress` when it starts and `success` or `failed` when it ends, with the same key both times. If rolling back means deploying the older version again, record that as a new deployment with its own key so that it gets a marker on your charts.

## Browse deployments

Filter the list using status tabs (**All**, **Success**, **Failed**, **In progress**, **Rolled back**), **Service** and **Environment** dropdowns, and the time range picker (defaults to **All time**; click **Clear filters** to reset). Results paginate at `15` per page, auto-refresh every `10` seconds, and persist filters in the URL.

<figure>
  <img src="/docs/screenshots/product/deployments.webp" alt="Deployments list showing Cartlane releases across payments-service, checkout-api, inventory-service, cart-service, and shipping-service with status badges and author metadata" loading="lazy" />
  <figcaption>The Deployments list with status, service, environment, and time-range filters.</figcaption>
</figure>

## Inspect release impact

Open any deployment to inspect:

- **Before / after performance comparison:** Symmetric comparisons across `15m`, `30m`, `1h` (default), `6h`, and `24h` windows over `Server` (`kind = 2`) spans for **Error rate**, **p95 latency**, and **Throughput** (40 chart buckets). When a deploy is newer than the selected window, Orvo clamps both before and after windows equally to the elapsed duration and notes that the window is still collecting. If no traces match the deployment's `environment`, Orvo automatically falls back to comparing all environments for that `service` and displays a banner.
- **Explore after deployment:** Pre-filtered shortcuts into [Traces](/docs/product/traces) (`Traces` and `Error traces`) and [Logs](/docs/product/logs) scoped to the post-deploy window, `service`, and `environment`.
- **Related incidents:** Up to **10** [Incidents](/docs/product/incidents) opened between **30 minutes before and 2 hours after** `deployedAt` (prioritizing matching service names).

<figure>
  <img src="/docs/screenshots/product/deployment-detail.webp" alt="Deployment detail page for payments-service v2.14.3 showing release metadata alongside before/after Error rate, p95 latency, and Throughput charts" loading="lazy" />
  <figcaption>Deployment detail for v2.14.3 comparing error rate, p95 latency, and throughput before and after rollout.</figcaption>
</figure>

## Chart annotations

Orvo renders deployment markers intentionally on **time-series charts where release timing helps diagnose a shift**, instead of cluttering log lists or static tables:

- **Home:** `⋯ → Deployment markers` across the **Error rate** and **p95 latency** charts
- **Metrics:** **Deploys (`N`)** toggle button on metric time-series charts
- **Custom dashboards:** `⋯ → Deployment markers` on time-series panels (`traces`, `metrics`, and `logs`), automatically scoped to each panel's **Service** and **Environment** filters when set
- **Deployment detail:** Always shown on the three before/after comparison charts

Your toggle preference is persisted via browser cookie across **Home**, **Metrics**, and **Dashboards**. Pins within 20 px cluster together using the highest-priority status color (`failed` > `rolled_back` > `in_progress` > `success`). Hover or focus any pin to inspect the release version, status, service, environment, commit message, author, and timestamp—or click straight through to the deployment detail page.

<figure>
  <img src="/docs/screenshots/product/deployment-marker-hover.webp" alt="Home Error rate chart with the v2.14.3 deployment marker focused, showing the release popover anchored to the inflection point" loading="lazy" />
  <figcaption>Hovering or focusing a deployment marker pin reveals release metadata right where error rate or latency shifted.</figcaption>
</figure>

## Query deployments from an assistant or Find

- **Scout:** Every deployment detail page includes the header sparkle button (**Open Scout**), passing service, environment, version, status, commit SHA, and timestamp. Scout exposes `list_deployments` and `get_deployment_impact`.
- **Find (`F`):** Press `F` to search deployments across `version`, `service`, `commitSha`, `author`, and `commitMessage`, or run natural-language queries such as `"Failed production deployments this week"`.
- **Incidents:** Threshold alerts that open an incident automatically include deployments from the preceding **2 hours** in Slack, email, webhook payloads, and the incident detail page.
- **MCP:** The external [MCP server](/docs/integrations/mcp) exposes read-only `list_deployments` and `get_deployment_impact`.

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
