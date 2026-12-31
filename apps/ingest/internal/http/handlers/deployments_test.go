package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/errs"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/models"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/services/authservice"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/services/ingestservice"
	httpmiddleware "github.com/orvo-sh/orvo/apps/ingest/internal/http/middleware"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/apperr"
)

type fakeAuthService struct {
	resolved *models.ResolvedIngestionKey
	err      apperr.Error
}

func (f fakeAuthService) ResolveIngestionKey(_ context.Context, _ string) (*models.ResolvedIngestionKey, apperr.Error) {
	return f.resolved, f.err
}

var _ authservice.Service = fakeAuthService{}

type fakeIngestService struct {
	lastInput ingestservice.IngestDeploymentInput
	result    *ingestservice.IngestDeploymentResult
	err       apperr.Error
}

func (f *fakeIngestService) IngestLogs(context.Context, ingestservice.IngestLogsInput) apperr.Error {
	return nil
}

func (f *fakeIngestService) IngestTraces(context.Context, ingestservice.IngestTracesInput) apperr.Error {
	return nil
}

func (f *fakeIngestService) IngestMetrics(context.Context, ingestservice.IngestMetricsInput) apperr.Error {
	return nil
}

func (f *fakeIngestService) IngestHeartbeatCheckIn(context.Context, string) (time.Time, apperr.Error) {
	return time.Time{}, nil
}

func (f *fakeIngestService) IngestDeployment(_ context.Context, input ingestservice.IngestDeploymentInput) (*ingestservice.IngestDeploymentResult, apperr.Error) {
	f.lastInput = input
	return f.result, f.err
}

func (f *fakeIngestService) ListUptimeTargets(context.Context) ([]ingestservice.UptimeTarget, apperr.Error) {
	return nil, nil
}

func (f *fakeIngestService) IngestUptimeResults(context.Context, ingestservice.UptimeResultsInput) (ingestservice.UptimeResultsSummary, apperr.Error) {
	return ingestservice.UptimeResultsSummary{}, nil
}

func (f *fakeIngestService) Close() {}

func TestDeploymentsHandler(t *testing.T) {
	resolved := &models.ResolvedIngestionKey{
		OrganizationID: "org_1",
		AppID:          "app_1",
		IngestionKeyID: "ingk_1",
	}

	t.Run("requires bearer ingestion key", func(t *testing.T) {
		fakeIngest := &fakeIngestService{}
		handler := httpmiddleware.NewIngestionKeyResolver(fakeAuthService{
			err: errs.ErrInvalidIngestionKey,
		})(NewDeploymentsHandler(fakeIngest))

		req := httptest.NewRequest(http.MethodPost, "/v1/deployments", bytes.NewBufferString(`{}`))
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("expected 401, got %d", rec.Code)
		}
	})

	t.Run("rejects non-POST methods", func(t *testing.T) {
		fakeIngest := &fakeIngestService{}
		handler := httpmiddleware.NewIngestionKeyResolver(fakeAuthService{
			resolved: resolved,
		})(NewDeploymentsHandler(fakeIngest))

		req := httptest.NewRequest(http.MethodGet, "/v1/deployments", nil)
		req.Header.Set("Authorization", "Bearer ing_test")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusMethodNotAllowed {
			t.Fatalf("expected 405, got %d", rec.Code)
		}
	})

	t.Run("returns 201 on new deployment and forwards header idempotency key", func(t *testing.T) {
		deployedAt := time.Date(2026, 12, 10, 14, 30, 0, 0, time.UTC)
		fakeIngest := &fakeIngestService{
			result: &ingestservice.IngestDeploymentResult{
				ID:          "dep_123",
				Service:     "checkout-api",
				Environment: "production",
				Version:     "v2.14.3",
				Status:      "success",
				DeployedAt:  deployedAt,
				Created:     true,
			},
		}
		handler := httpmiddleware.NewIngestionKeyResolver(fakeAuthService{
			resolved: resolved,
		})(NewDeploymentsHandler(fakeIngest))

		req := httptest.NewRequest(http.MethodPost, "/v1/deployments", bytes.NewBufferString(`{
			"service": "checkout-api",
			"environment": "production",
			"version": "v2.14.3",
			"idempotencyKey": "body-key",
			"deployedAt": "2025-06-10T14:30:00Z"
		}`))
		req.Header.Set("Authorization", "Bearer ing_test")
		req.Header.Set("Idempotency-Key", "header-key")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusCreated {
			t.Fatalf("expected 201, got %d (%s)", rec.Code, rec.Body.String())
		}
		if fakeIngest.lastInput.IdempotencyKey != "header-key" {
			t.Fatalf("expected header-key to take precedence, got %q", fakeIngest.lastInput.IdempotencyKey)
		}
		if fakeIngest.lastInput.ResolvedIngestionKey.AppID != "app_1" {
			t.Fatalf("expected app_1, got %q", fakeIngest.lastInput.ResolvedIngestionKey.AppID)
		}

		var body map[string]any
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatalf("decode response: %v", err)
		}
		if body["id"] != "dep_123" || body["created"] != true {
			t.Fatalf("unexpected response body: %v", body)
		}
	})

	t.Run("returns 200 on idempotent replay", func(t *testing.T) {
		fakeIngest := &fakeIngestService{
			result: &ingestservice.IngestDeploymentResult{
				ID:          "dep_123",
				Service:     "checkout-api",
				Environment: "production",
				Version:     "v2.14.3",
				Status:      "success",
				DeployedAt:  time.Now().UTC(),
				Created:     false,
			},
		}
		handler := httpmiddleware.NewIngestionKeyResolver(fakeAuthService{
			resolved: resolved,
		})(NewDeploymentsHandler(fakeIngest))

		req := httptest.NewRequest(http.MethodPost, "/v1/deployments", bytes.NewBufferString(`{
			"service": "checkout-api",
			"environment": "production",
			"version": "v2.14.3"
		}`))
		req.Header.Set("Authorization", "Bearer ing_test")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", rec.Code)
		}
	})

	t.Run("rejects payloads larger than 64 KiB", func(t *testing.T) {
		fakeIngest := &fakeIngestService{}
		handler := httpmiddleware.NewIngestionKeyResolver(fakeAuthService{
			resolved: resolved,
		})(NewDeploymentsHandler(fakeIngest))

		oversize := bytes.Repeat([]byte("a"), 65*1024)
		req := httptest.NewRequest(http.MethodPost, "/v1/deployments", bytes.NewReader(oversize))
		req.Header.Set("Authorization", "Bearer ing_test")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusRequestEntityTooLarge {
			t.Fatalf("expected 413, got %d", rec.Code)
		}
	})

	t.Run("rejects invalid deployedAt format", func(t *testing.T) {
		fakeIngest := &fakeIngestService{}
		handler := httpmiddleware.NewIngestionKeyResolver(fakeAuthService{
			resolved: resolved,
		})(NewDeploymentsHandler(fakeIngest))

		req := httptest.NewRequest(http.MethodPost, "/v1/deployments", bytes.NewBufferString(`{
			"service": "checkout-api",
			"environment": "production",
			"version": "v2.14.3",
			"deployedAt": "not-a-timestamp"
		}`))
		req.Header.Set("Authorization", "Bearer ing_test")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusBadRequest {
			t.Fatalf("expected 400, got %d", rec.Code)
		}
	})
}
