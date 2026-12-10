---
title: Deployments
description: Record releases from CI/CD, annotate service charts, compare before/after performance, and correlate changes with Scout.
order: 9
previous: product/incidents
next: product/scout
---

# Deployments

Deployment tracking records when your services ship so you can see every release directly on Orvo charts, compare performance before and after a rollout, and correlate production incidents with recent changes.

![Orvo Deployments list](/docs/screenshots/product/deployments.png)

## Record a deployment

You can send deployment events from any CI/CD pipeline using either the official [Orvo Deploy Action](/docs/integrations/github) for GitHub Actions or a standard `POST /v1/deployments` HTTP request with `curl`.

> **Tip:** If you don't have a release version or build identifier readily available, use the commit subject (the first line of the commit message) as `version`. A descriptive subject makes releases easier to recognize while debugging. Keep it within 128 characters and send `commitSha` alongside it to identify the exact commit.

### GitHub Actions

Add `orvo-sh/deploy-action@v1` to your workflow using an app ingestion key (`ORVO_INGESTION_KEY`):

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

### cURL

You can record a deployment from any script, container build, or CI runner:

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

To update an existing deployment from `in_progress` to `success` or `failed`, send a second request with the same `Idempotency-Key`.

## Inspect release impact

Open any deployment under **Monitoring → Deployments** to review:

- **Before / after performance comparison:** On-demand error rate, p50 and p95 latency, and throughput comparisons across `15m`, `30m`, `1h`, `6h`, and `24h` windows.
- **Commit and author metadata:** Direct commit link, SHA, commit message, and deployer attribution.
- **Related incidents and telemetry:** Incidents opened around the release window plus pre-filtered shortcuts into [Traces](/docs/product/traces) and [Logs](/docs/product/logs).

![Orvo Deployment detail view](/docs/screenshots/product/deployment-detail.png)

## Chart annotations

Recorded deployments automatically appear as vertical release markers on **Overview**, **Metrics**, **Dashboard** time-series panels, and **Deployment** comparison charts. Hover any marker to inspect the version, service, environment, author, and commit message, or click through to the deployment detail view.

## Pair with OpenTelemetry attributes

First-class deployment tracking works alongside OpenTelemetry resource attributes. Where possible, also attach:

- `deployment.environment`
- `deployment.version`

Setting `deployment.environment` on your services ensures Orvo's on-demand comparisons and dashboard overlays match the exact environment you deployed to.

## Alert and Scout correlation

- **Incidents & alerts:** When a threshold alert opens an incident, Orvo includes recent deployments from the preceding two hours as neutral context in Slack, email, webhook payloads, and the incident detail page.
- **Scout AI & Find:** Ask [Scout](/docs/product/scout) whether a recent deployment coincided with an error spike, or press `F` and type `"Failed production deployments this week"` to jump straight to filtered releases.

## Related pages

- [Track a deployment](/docs/guides/track-a-deployment)
- [GitHub integration](/docs/integrations/github)
- [HTTP API reference](/docs/reference/api)
