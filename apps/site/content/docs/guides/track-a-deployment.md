---
title: Track a deployment
seoTitle: How to track deployments from CI/CD
description: Record CI/CD releases in Orvo, match them to service.version telemetry, and inspect before/after impact.
updated: 2026-12-31
order: 5
previous: guides/monitor-a-cron-job
next: guides/create-useful-alerts
---

# Track a deployment

Recording deployments in Orvo lets you overlay release markers across charts, compare before-and-after error rate, p95 latency, and throughput, and tie production incidents directly to recent rollouts.

## 1. Send deployment events from CI/CD

### GitHub Actions (recommended)

Add `orvo-sh/deploy-action@v1` after your deploy step using an app ingestion key (`ORVO_INGESTION_KEY`):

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

### Other CI/CD systems (`cURL`)

Send a `POST` request to `https://ingest.orvo.sh/v1/deployments` (up to `64 KiB` JSON) using `Idempotency-Key` so retries or `in_progress` → `success`/`failed`/`rolled_back` status transitions update the same marker:

```bash
curl -fsS -X POST "https://ingest.orvo.sh/v1/deployments" \
  -H "Authorization: Bearer $ORVO_INGESTION_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: deploy-checkout-api-${BUILD_ID}" \
  -d '{
    "service": "checkout-api",
    "environment": "production",
    "version": "v2.14.3",
    "commitSha": "9f82c1a4e7b6d5c3a2f1098e7d6c5b4a3f2e1d0c",
    "status": "success"
  }'
```

## 2. Match OpenTelemetry resource attributes

Keep your service's OpenTelemetry resource attributes aligned with your deployment payload:

```sh
OTEL_SERVICE_NAME=checkout-api
OTEL_RESOURCE_ATTRIBUTES="deployment.environment.name=production,service.version=9f82c1a4e7b6d5c3a2f1098e7d6c5b4a3f2e1d0c"
```

- `service.name` and `deployment.environment.name` (fallback `deployment.environment`) must match `service` and `environment` on the deployment record.
- Setting `service.version` to your deployed commit SHA (matching `commitSha`) or `version` lets Orvo match post-deploy telemetry to the running release (legacy `deployment.version` is also checked as a fallback).

## 3. Verify release impact in Orvo

1. Open **Monitoring → Deployments** (or press `F` and search by version, service, commit SHA, or `"Open the latest deployment"`).
2. Confirm release pins appear on **Overview**, **Metrics** (**Deploys (`N`)** toggle), and **Custom dashboards** (`⋯ → Deployment markers`).
3. Open a deployment detail page to inspect:
   - **Performance comparison** (`15m`, `30m`, `1h`, `6h`, `24h`): before vs. after **Error rate**, **p95 latency**, and **Throughput**.
   - **Explore after deployment:** Pre-filtered **Traces**, **Error traces**, and **Logs** shortcuts.
   - **Related incidents:** Incidents opened between `30m` before and `2h` after `deployedAt`.
4. Click the header sparkle icon (**Open Scout**) on the deployment detail page to ask [Scout](/docs/product/scout) whether a regression followed the release.

## Next steps

- [Deployments](/docs/product/deployments): Full field validation rules, idempotency behavior, and troubleshooting.
- [GitHub integration](/docs/integrations/github): Complete `orvo-sh/deploy-action@v1` input and output reference.
- [Incidents](/docs/product/incidents): How recent deployments appear automatically inside open incidents.
