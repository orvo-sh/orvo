---
title: GitHub
description: Sign in to Orvo with GitHub and record deployments from GitHub Actions.
order: 4
previous: integrations/webhooks
next: integrations/mcp
---

# GitHub

You can connect GitHub to Orvo in two ways: signing in with your GitHub account, and recording deployments automatically from GitHub Actions workflows.

## Sign in with GitHub

Select **Continue with GitHub** on the Orvo sign-in page and authorize the requested account access. Your organization membership and app access are still managed in Orvo. This OAuth sign-in connects your user identity; it does not import repositories, pull requests, or deployments automatically.

## Record deployments with GitHub Actions

Use [`orvo-sh/deploy-action`](https://github.com/orvo-sh/deploy-action) in your deployment workflow to record releases in Orvo.

Store an app ingestion key from **Settings → Ingestion keys** as a repository or environment secret named `ORVO_INGESTION_KEY`:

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

> **Tip:** If you don't have a release version readily available, use the commit subject as `version` so you can recognize the change while debugging. After checking out the code being deployed, capture it with `git log -1 --pretty=%s | cut -c 1-128` in a step output and pass that output to the action's `version` input. Keep sending the commit SHA to identify the exact commit.

By default, the action detects and sends:

- **Commit SHA & message:** From `GITHUB_SHA` and `git log -1`
- **Repository URL:** From `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}` (used to build clickable commit links)
- **Author name & avatar:** From git commit metadata and the GitHub event payload
- **Idempotency key:** `gha-${GITHUB_RUN_ID}-${GITHUB_JOB}-${service}` so workflow retries do not create duplicate entries

### Track `in_progress` through completion

Pass a shared `idempotency-key` before and after your deploy step to update the same deployment record:

```yaml
- name: Mark deployment in progress
  uses: orvo-sh/deploy-action@v1
  with:
    ingestion-key: ${{ secrets.ORVO_INGESTION_KEY }}
    service: checkout-api
    environment: production
    version: ${{ github.sha }}
    status: in_progress
    idempotency-key: deploy-${{ github.run_id }}-${{ github.job }}

- name: Deploy service
  run: ./scripts/deploy.sh

- name: Record deployment result
  if: always()
  uses: orvo-sh/deploy-action@v1
  with:
    ingestion-key: ${{ secrets.ORVO_INGESTION_KEY }}
    service: checkout-api
    environment: production
    version: ${{ github.sha }}
    status: ${{ job.status == 'success' && 'success' || 'failed' }}
    idempotency-key: deploy-${{ github.run_id }}-${{ github.job }}
```

### Using `curl` directly in GitHub Actions

If you prefer not to reference a third-party action step, post directly to `POST /v1/deployments`:

```yaml
- name: Record deployment in Orvo
  if: always()
  env:
    ORVO_INGESTION_KEY: ${{ secrets.ORVO_INGESTION_KEY }}
  run: |
    STATUS="success"
    if [ "${{ job.status }}" != "success" ]; then STATUS="failed"; fi
    jq -n \
      --arg service "checkout-api" \
      --arg environment "production" \
      --arg version "${{ github.ref_name }}-${{ github.sha }}" \
      --arg commitSha "${{ github.sha }}" \
      --arg commitMessage "$(git log -1 --pretty=%s 2>/dev/null || true)" \
      --arg repositoryUrl "${{ github.server_url }}/${{ github.repository }}" \
      --arg author "${{ github.actor }}" \
      --arg status "$STATUS" \
      '{service:$service,environment:$environment,version:$version,commitSha:$commitSha,commitMessage:$commitMessage,repositoryUrl:$repositoryUrl,author:$author,status:$status}' \
    | curl -fsS -X POST "https://ingest.orvo.sh/v1/deployments" \
        -H "Authorization: Bearer ${ORVO_INGESTION_KEY}" \
        -H "Content-Type: application/json" \
        -H "Idempotency-Key: gha-${{ github.run_id }}-${{ github.job }}" \
        --data-binary @-
```

## Correlate releases with OpenTelemetry

Set `service.version` on the running service’s OpenTelemetry resource, using the exact deployed build SHA. Set the action’s `commit-sha` input to that same SHA, even if the deploy job checks out a different commit. Also make sure the marker’s service and environment match the resource’s `service.name` and `deployment.environment.name`. If you use a non-SHA release version, set `service.version` and the action’s `version` input to the same value. Put the version on the shared resource so logs, spans, and metric points inherit it.

## Related pages

- [Deployments](/docs/product/deployments)
- [Track a deployment](/docs/guides/track-a-deployment)
- [HTTP API reference](/docs/reference/api)
