package ingestservice

import (
	"context"
	"log/slog"
	"testing"
	"time"

	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/errs"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/models"
)

func TestIngestDeploymentValidationAndHelpers(t *testing.T) {
	svc := &service{logger: slog.Default()}
	validKey := models.ResolvedIngestionKey{
		OrganizationID: "org_1",
		AppID:          "app_1",
		IngestionKeyID: "ingk_1",
	}

	t.Run("rejects missing required fields and unsafe URLs before DB access", func(t *testing.T) {
		future := time.Now().UTC().Add(48 * time.Hour)
		cases := []struct {
			name  string
			input IngestDeploymentInput
		}{
			{
				name: "missing service",
				input: IngestDeploymentInput{
					ResolvedIngestionKey: validKey,
					Environment:          "production",
					Version:              "v1.0.0",
				},
			},
			{
				name: "missing environment",
				input: IngestDeploymentInput{
					ResolvedIngestionKey: validKey,
					Service:              "api",
					Version:              "v1.0.0",
				},
			},
			{
				name: "missing version",
				input: IngestDeploymentInput{
					ResolvedIngestionKey: validKey,
					Service:              "api",
					Environment:          "production",
				},
			},
			{
				name: "invalid status",
				input: IngestDeploymentInput{
					ResolvedIngestionKey: validKey,
					Service:              "api",
					Environment:          "production",
					Version:              "v1.0.0",
					Status:               "cancelled",
				},
			},
			{
				name: "javascript repositoryUrl",
				input: IngestDeploymentInput{
					ResolvedIngestionKey: validKey,
					Service:              "api",
					Environment:          "production",
					Version:              "v1.0.0",
					RepositoryUrl:        "javascript:alert(1)",
				},
			},
			{
				name: "non-https authorAvatarUrl",
				input: IngestDeploymentInput{
					ResolvedIngestionKey: validKey,
					Service:              "api",
					Environment:          "production",
					Version:              "v1.0.0",
					AuthorAvatarUrl:      "http://avatars.githubusercontent.com/u/1",
				},
			},
			{
				name: "deployedAt far in future",
				input: IngestDeploymentInput{
					ResolvedIngestionKey: validKey,
					Service:              "api",
					Environment:          "production",
					Version:              "v1.0.0",
					DeployedAt:           &future,
				},
			},
		}

		for _, tc := range cases {
			t.Run(tc.name, func(t *testing.T) {
				_, appErr := svc.IngestDeployment(context.Background(), tc.input)
				if appErr != errs.ErrMalformedPayload {
					t.Fatalf("expected ErrMalformedPayload, got %v", appErr)
				}
			})
		}
	})

	t.Run("derives deterministic idempotency keys", func(t *testing.T) {
		explicit := computeDeploymentIdempotencyKey("gha-1", "api", "prod", "v1", "abc")
		if explicit != "explicit:gha-1" {
			t.Fatalf("unexpected explicit key: %q", explicit)
		}

		autoA := computeDeploymentIdempotencyKey("", "api", "prod", "v1", "abc")
		autoB := computeDeploymentIdempotencyKey("", "api", "prod", "v1", "abc")
		autoC := computeDeploymentIdempotencyKey("", "api", "prod", "v1", "def")

		if autoA != autoB {
			t.Fatalf("expected deterministic fallback key, got %q != %q", autoA, autoB)
		}
		if autoA == autoC {
			t.Fatalf("expected different commitSha to yield different fallback key")
		}
	})
}
