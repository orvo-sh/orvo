---
title: GitHub
seoTitle: GitHub sign-in and deployment tracking
description: Sign in with GitHub OAuth and record CI/CD deployments using orvo-sh/deploy-action@v1 or cURL.
updated: 2026-12-31
order: 4
previous: integrations/webhooks
next: integrations/mcp
---

# GitHub

Orvo integrates with GitHub in two ways: **GitHub OAuth** for user sign-in, and the official **`orvo-sh/deploy-action@v1`** GitHub Action for [Deployment tracking](/docs/product/deployments). (GitHub sign-in handles authentication only—Orvo does not access or sync your repositories.)

## Record deployments with `orvo-sh/deploy-action@v1`

Add the action after your deploy step in `.github/workflows/*.yml`, authenticating with an app ingestion key stored in repository secrets (`ORVO_INGESTION_KEY`):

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

### Action inputs

| Input | Required | Default / behavior |
| --- | --- | --- |
| `ingestion-key` | Yes | App ingestion key (`ORVO_INGESTION_KEY`). |
| `service` | Yes | Service name (`1–128` chars), matching OTel `service.name`. |
| `environment` | Yes | Environment (`1–64` chars), matching OTel `deployment.environment.name`. |
| `version` | Yes | Version label (`1–128` chars), e.g., tag or commit subject. |
| `status` | No | `in_progress`, `success` (default), `failed`, or `rolled_back`. |
| `commit-sha` | No | Defaults to `GITHUB_SHA`. |
| `commit-message` | No | Defaults to `git log -1 --pretty=%s` (truncated to `1,000` chars). |
| `repository-url` | No | Defaults to `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}`. |
| `author` | No | Defaults to `git log -1 --pretty=%an`, falling back to `GITHUB_ACTOR`. |
| `author-avatar-url` | No | Uses `sender.avatar_url` from `GITHUB_EVENT_PATH`, falling back to `${GITHUB_SERVER_URL}/${GITHUB_ACTOR}.png?size=64` (HTTPS only). |
| `deployed-at` | No | Optional RFC3339 timestamp (defaults to server time). |
| `idempotency-key` | No | Defaults to `gha-${GITHUB_RUN_ID}-${GITHUB_JOB}-${ORVO_SERVICE}`. |
| `ingest-url` | No | Defaults to `https://ingest.orvo.sh` (override for self-hosted Orvo). |

### Action outputs

| Output | Description |
| --- | --- |
| `deployment-id` | The created or updated Orvo deployment ID (`dep_...`). |
| `created` | `"true"` when newly created (`201`), `"false"` when updated via `Idempotency-Key` (`200`). |

## Record deployments with `cURL` in GitHub Actions

If you prefer a shell step over the action, include `-${service}` in `Idempotency-Key` (so multi-service jobs do not collide) and truncate commit messages to `1,000` characters:

```yaml
- name: Record deployment in Orvo
  if: always()
  env:
    ORVO_INGESTION_KEY: ${{ secrets.ORVO_INGESTION_KEY }}
    SERVICE_NAME: checkout-api
  run: |
    COMMIT_MSG=$(git log -1 --pretty=%s | cut -c1-1000)
    PAYLOAD=$(jq -n \
      --arg service "$SERVICE_NAME" \
      --arg env "production" \
      --arg version "${{ github.ref_name }}-${{ github.sha }}" \
      --arg sha "${{ github.sha }}" \
      --arg msg "$COMMIT_MSG" \
      --arg repo "${{ github.server_url }}/${{ github.repository }}" \
      --arg author "${{ github.actor }}" \
      --arg status "${{ job.status == 'success' && 'success' || 'failed' }}" \
      '{service:$service, environment:$env, version:$version, commitSha:$sha, commitMessage:$msg, repositoryUrl:$repo, author:$author, status:$status}')
    curl -fsS -X POST "https://ingest.orvo.sh/v1/deployments" \
      -H "Authorization: Bearer $ORVO_INGESTION_KEY" \
      -H "Content-Type: application/json" \
      -H "Idempotency-Key: gha-${{ github.run_id }}-${{ github.job }}-${SERVICE_NAME}" \
      -d "$PAYLOAD"
```

## Match your telemetry to deployments

Set `service.name`, `deployment.environment.name`, and `service.version` (matching your deployed `commitSha` or `version`) in your service's OpenTelemetry resource attributes so before/after comparisons and release telemetry links correlate cleanly.

## Troubleshooting

- **Missing commit message or author in `orvo-sh/deploy-action`.** Add `uses: actions/checkout@v4` earlier in the job so `git log -1` can read commit metadata.
- **`400 malformed_payload` on custom `cURL` step.** Check that `commitMessage` is ≤`1,000` characters, `authorAvatarUrl` uses `https://`, and `service` / `version` are ≤`128` characters.
- **Two services in the same job overwrite each other.** Include the service name in `Idempotency-Key` (`gha-<run_id>-<job>-<service>`).

## Next steps

- [Deployments](/docs/product/deployments): Browse deployments, performance comparisons, and chart pins.
- [Track a deployment](/docs/guides/track-a-deployment): End-to-end release correlation guide.
- [API reference](/docs/reference/api): Full `POST /v1/deployments` field specifications.
