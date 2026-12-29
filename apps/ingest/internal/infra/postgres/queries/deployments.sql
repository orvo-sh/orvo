-- name: UpsertDeployment :one
INSERT INTO deployment (
  id,
  app_id,
  idempotency_key,
  service,
  environment,
  version,
  commit_sha,
  commit_message,
  repository_url,
  author,
  author_avatar_url,
  status,
  deployed_at
)
VALUES (
  $1,
  $2,
  $3,
  $4,
  $5,
  $6,
  $7,
  $8,
  $9,
  $10,
  $11,
  $12,
  COALESCE(sqlc.narg('deployed_at')::timestamp, NOW())
)
ON CONFLICT (app_id, idempotency_key) DO UPDATE SET
  status = EXCLUDED.status,
  commit_sha = COALESCE(NULLIF(EXCLUDED.commit_sha, ''), deployment.commit_sha),
  commit_message = COALESCE(NULLIF(EXCLUDED.commit_message, ''), deployment.commit_message),
  repository_url = COALESCE(NULLIF(EXCLUDED.repository_url, ''), deployment.repository_url),
  author = COALESCE(NULLIF(EXCLUDED.author, ''), deployment.author),
  author_avatar_url = COALESCE(NULLIF(EXCLUDED.author_avatar_url, ''), deployment.author_avatar_url),
  deployed_at = COALESCE(sqlc.narg('deployed_at')::timestamp, deployment.deployed_at),
  updated_at = NOW()
RETURNING
  id,
  app_id,
  service,
  environment,
  version,
  commit_sha,
  commit_message,
  repository_url,
  author,
  author_avatar_url,
  status,
  deployed_at,
  created_at,
  updated_at,
  (xmax = 0)::boolean AS created;
