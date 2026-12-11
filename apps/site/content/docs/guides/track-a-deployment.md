---
title: Track a deployment
description: Record a release from CI/CD and measure what changed in production.
order: 5
previous: guides/monitor-a-cron-job
next: guides/create-useful-alerts
---

# Track a deployment

Scenario: a new Cartlane release went out and errors increased.

## When to use this guide

Use it whenever you ship code and want immediate visibility into whether error rate, latency, or throughput shifted after a rollout.

## Step 1: record the deployment from CI/CD

Send a deployment event when your pipeline ships using [Orvo Deploy Action](/docs/integrations/github) or `curl`:

```yaml
- name: Record deployment in Orvo
  if: always()
  uses: orvo-sh/deploy-action@v1
  with:
    ingestion-key: ${{ secrets.ORVO_INGESTION_KEY }}
    service: payments-api
    environment: production
    version: ${{ github.ref_name }}-${{ github.sha }}
    status: ${{ job.status == 'success' && 'success' || 'failed' }}
```

Or via `curl` from any CI/CD system:

```bash
curl -fsS -X POST "https://ingest.orvo.sh/v1/deployments" \
  -H "Authorization: Bearer YOUR_INGESTION_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: deploy-payments-v2.14.3" \
  -d '{
    "service": "payments-api",
    "environment": "production",
    "version": "v2.14.3",
    "commitSha": "9f82c1a4e7b6d5c3a2f1098e7d6c5b4a3f2e1d0c",
    "commitMessage": "fix: pool timeout on payment retries",
    "author": "Alex Rivera",
    "status": "success"
  }'
```

## Step 2: check chart annotations and before/after metrics

1. Open **Overview** or **Metrics** — a vertical release marker appears at the deployment timestamp. Hover the marker to confirm the version, author, and commit message.
2. Click through to the **Deployment detail** view under **Monitoring → Deployments** to review on-demand **before vs. after** error rate, p50/p95 latency, and throughput across `15m`, `30m`, `1h`, `6h`, or `24h`.

## Step 3: inspect related incidents, logs, and traces

From the deployment detail page:

- Check **Related incidents** opened around the release window.
- Use **Traces**, **Error traces**, and **Logs** to open the matching service and environment after the rollout. The links stop before the next successful deployment or rollback. When logs or traces carry a `service.version` resource attribute matching the marker’s commit SHA or version, the links add that filter for the matching signal. Existing `deployment.version` tags matching the marker’s version still work. Without it, the links show a time window, not proof that the release emitted every record.

## Step 4: verify correlation with Scout

Click **Ask Scout** on the deployment page to check whether the timing aligns with failing spans or log errors. Remember that deployment timing alone is correlation — inspect the failing trace or commit diff before deciding whether to roll back.

## Related pages

- [Deployments](/docs/product/deployments)
- [HTTP API reference](/docs/reference/api)
- [Find the root cause of an error](/docs/guides/find-the-root-cause-of-an-error)
