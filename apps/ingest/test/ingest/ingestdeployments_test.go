package ingest_test

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	chdriver "github.com/ClickHouse/clickhouse-go/v2/lib/driver"

	chclient "github.com/orvo-sh/orvo/apps/ingest/internal/infra/clickhouse"
	pgclient "github.com/orvo-sh/orvo/apps/ingest/internal/infra/postgres"
	"github.com/orvo-sh/orvo/apps/ingest/test"
)

func TestIngestDeployments(t *testing.T) {
	withIngestFlowEnv(t, func(ctx context.Context, addr string, postgresDB *pgclient.Client, clickhouseDB *chclient.Client, clickhouseRaw chdriver.Conn) {
		app, err := test.SeedApp(ctx, postgresDB, test.SeedAppInput{
			Suffix:     "deployments_ok",
			Plan:       "pro",
			Status:     "active",
			LimitBytes: 1024 * 1024,
		})
		if err != nil {
			t.Fatalf("seed deployments app: %v", err)
		}

		revokedApp, err := test.SeedApp(ctx, postgresDB, test.SeedAppInput{
			Suffix:     "deployments_revoked",
			Plan:       "pro",
			Status:     "active",
			LimitBytes: 1024 * 1024,
		})
		if err != nil {
			t.Fatalf("seed revoked deployments app: %v", err)
		}

		deployedAt := time.Now().UTC().Add(-15 * time.Minute).Format(time.RFC3339)
		var createdDeploymentID string

		test.Run(t, test.RunConfig{
			Addr:          addr,
			PostgresDB:    postgresDB,
			ClickhouseDB:  clickhouseDB,
			ClickhouseRaw: clickhouseRaw,
			Tests: []test.Test{
				{
					Name: "valid deployment with explicit idempotency key creates row",
					Input: test.HttpRequest{
						Method: http.MethodPost,
						URL:    "/v1/deployments",
						Headers: map[string]string{
							"Authorization":   "Bearer " + app.IngestionKey,
							"Content-Type":    "application/json",
							"Idempotency-Key": "gha-1001-deploy",
						},
						Body: []byte(fmt.Sprintf(`{
							"service": "checkout-api",
							"environment": "production",
							"version": "v2.14.3",
							"commitSha": "9f82c1a4e7b6",
							"repositoryUrl": "https://github.com/acme/checkout",
							"author": "Alex Rivera",
							"authorAvatarUrl": "https://avatars.githubusercontent.com/u/42?v=4",
							"status": "in_progress",
							"deployedAt": %q
						}`, deployedAt)),
					},
					Validators: []test.Validator{
						test.HttpStatusCodeValidator(http.StatusCreated),
						test.HttpJsonBodyValidator("returns created deployment payload", func(t *testing.T, body map[string]any) {
							id, _ := body["id"].(string)
							if !strings.HasPrefix(id, "dep_") {
								t.Fatalf("expected dep_ id prefix, got %q", id)
							}
							createdDeploymentID = id
							if body["created"] != true || body["status"] != "in_progress" {
								t.Fatalf("unexpected payload: %v", body)
							}
						}),
						test.EventuallyPostgresDBValidator(test.NewPostgresDBValidatorInput{
							Name:  "persists deployment row to matching app",
							Query: "SELECT app_id, service, environment, version, status, author, author_avatar_url FROM deployment WHERE app_id = $1 AND idempotency_key = $2",
							Args:  []any{app.AppID, "explicit:gha-1001-deploy"},
							Expected: []test.Row{{
								"app_id":            app.AppID,
								"service":           "checkout-api",
								"environment":       "production",
								"version":           "v2.14.3",
								"status":            "in_progress",
								"author":            "Alex Rivera",
								"author_avatar_url": "https://avatars.githubusercontent.com/u/42?v=4",
							}},
						}),
					},
				},
				{
					Name: "same idempotency key updates status without creating duplicate",
					Input: test.HttpRequest{
						Method: http.MethodPost,
						URL:    "/v1/deployments",
						Headers: map[string]string{
							"Authorization":   "Bearer " + app.IngestionKey,
							"Content-Type":    "application/json",
							"Idempotency-Key": "gha-1001-deploy",
						},
						Body: []byte(`{
							"service": "checkout-api",
							"environment": "production",
							"version": "v2.14.3",
							"commitMessage": "fix: pool timeout on retries",
							"status": "success"
						}`),
					},
					Validators: []test.Validator{
						test.HttpStatusCodeValidator(http.StatusOK),
						test.HttpJsonBodyValidator("preserves original id and sets created false", func(t *testing.T, body map[string]any) {
							if body["id"] != createdDeploymentID || body["created"] != false || body["status"] != "success" {
								t.Fatalf("unexpected replay payload: %v", body)
							}
						}),
						test.EventuallyPostgresDBValidator(test.NewPostgresDBValidatorInput{
							Name:  "updates status and keeps single row",
							Query: "SELECT status, commit_message FROM deployment WHERE app_id = $1 AND idempotency_key = $2",
							Args:  []any{app.AppID, "explicit:gha-1001-deploy"},
							Expected: []test.Row{{
								"status":         "success",
								"commit_message": "fix: pool timeout on retries",
							}},
						}),
					},
				},
				{
					Name: "fallback idempotency key deduplicates retries without header",
					Input: test.HttpRequest{
						Method: http.MethodPost,
						URL:    "/v1/deployments",
						Headers: map[string]string{
							"Authorization": "Bearer " + app.IngestionKey,
							"Content-Type":  "application/json",
						},
						Body: []byte(`{"service":"payments-api","environment":"staging","version":"v1.0.0"}`),
					},
					Validators: []test.Validator{
						test.HttpStatusCodeValidator(http.StatusCreated),
					},
				},
				{
					Name: "fallback retry returns 200 without duplicating",
					Input: test.HttpRequest{
						Method: http.MethodPost,
						URL:    "/v1/deployments",
						Headers: map[string]string{
							"Authorization": "Bearer " + app.IngestionKey,
							"Content-Type":  "application/json",
						},
						Body: []byte(`{"service":"payments-api","environment":"staging","version":"v1.0.0"}`),
					},
					Validators: []test.Validator{
						test.HttpStatusCodeValidator(http.StatusOK),
						test.EventuallyPostgresDBValidator(test.NewPostgresDBValidatorInput{
							Name:  "only one fallback deployment row exists",
							Query: "SELECT count(*)::bigint AS total FROM deployment WHERE app_id = $1 AND service = 'payments-api'",
							Args:  []any{app.AppID},
							Expected: []test.Row{{
								"total": int64(1),
							}},
						}),
					},
				},
				{
					Name: "rejects javascript repositoryUrl without persisting",
					Input: test.HttpRequest{
						Method: http.MethodPost,
						URL:    "/v1/deployments",
						Headers: map[string]string{
							"Authorization": "Bearer " + app.IngestionKey,
							"Content-Type":  "application/json",
						},
						Body: []byte(`{"service":"bad-svc","environment":"production","version":"v1","repositoryUrl":"javascript:alert(1)"}`),
					},
					Validators: []test.Validator{
						test.HttpStatusCodeValidator(http.StatusBadRequest),
						test.EventuallyPostgresDBValidator(test.NewPostgresDBValidatorInput{
							Name:     "no row persisted for bad url",
							Query:    "SELECT id FROM deployment WHERE app_id = $1 AND service = 'bad-svc'",
							Args:     []any{app.AppID},
							Expected: []test.Row{},
						}),
					},
				},
				{
					Name: "rejects missing and revoked ingestion keys",
					PreHook: func(ctx context.Context) error {
						_, err := postgresDB.Pool().Exec(ctx, "UPDATE ingestion_key SET revoked_at = now() WHERE id = $1", revokedApp.IngestionKeyID)
						return err
					},
					Input: test.HttpRequest{
						Method: http.MethodPost,
						URL:    "/v1/deployments",
						Headers: map[string]string{
							"Authorization": "Bearer " + revokedApp.IngestionKey,
							"Content-Type":  "application/json",
						},
						Body: []byte(`{"service":"api","environment":"production","version":"v1"}`),
					},
					Validators: []test.Validator{
						test.HttpStatusCodeValidator(http.StatusUnauthorized),
					},
				},
			},
		})
	})
}
