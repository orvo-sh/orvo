package handlers

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/services/ingestservice"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/apperr"
)

type fakeUptimeService struct {
	fakeIngestService
	targets []ingestservice.UptimeTarget
	input   ingestservice.UptimeResultsInput
}

func (f *fakeUptimeService) ListUptimeTargets(context.Context) ([]ingestservice.UptimeTarget, apperr.Error) {
	return f.targets, nil
}

func (f *fakeUptimeService) IngestUptimeResults(_ context.Context, input ingestservice.UptimeResultsInput) (ingestservice.UptimeResultsSummary, apperr.Error) {
	f.input = input
	return ingestservice.UptimeResultsSummary{Accepted: len(input.Results)}, nil
}

func TestUptimeTargetsHandlerAnswersNotModifiedForAMatchingETag(t *testing.T) {
	service := &fakeUptimeService{targets: []ingestservice.UptimeTarget{{
		ID: "upm_1", Revision: 1, IntervalSeconds: 60, TimeoutMs: 10000,
		Request: ingestservice.UptimeTargetRequest{Method: "GET", URL: "https://example.com", FollowRedirects: true},
		Expect:  ingestservice.UptimeTargetExpect{Status: []string{"200-299"}},
	}}}
	handler := NewUptimeTargetsHandler(service)

	first := httptest.NewRecorder()
	handler.ServeHTTP(first, httptest.NewRequest(http.MethodGet, "/v1/uptime/targets", nil))
	if first.Code != http.StatusOK {
		t.Fatalf("got %d", first.Code)
	}
	var body struct {
		Targets []map[string]any `json:"targets"`
	}
	if err := json.Unmarshal(first.Body.Bytes(), &body); err != nil || len(body.Targets) != 1 {
		t.Fatalf("unexpected body %s", first.Body.String())
	}
	etag := first.Header().Get("ETag")
	if etag == "" {
		t.Fatal("expected an ETag")
	}

	second := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodGet, "/v1/uptime/targets", nil)
	request.Header.Set("If-None-Match", etag)
	handler.ServeHTTP(second, request)
	if second.Code != http.StatusNotModified || second.Body.Len() != 0 {
		t.Fatalf("got %d with %q", second.Code, second.Body.String())
	}
}

func TestUptimeResultsHandler(t *testing.T) {
	service := &fakeUptimeService{}
	handler := NewUptimeResultsHandler(service)

	accepted := httptest.NewRecorder()
	handler.ServeHTTP(accepted, httptest.NewRequest(http.MethodPost, "/v1/uptime/results", strings.NewReader(
		`{"region":"weur","colo":"FRA","proberVersion":"abc","results":[{"monitorId":"upm_1","revision":1,"ok":true}]}`,
	)))
	if accepted.Code != http.StatusAccepted || service.input.Region != "weur" || len(service.input.Results) != 1 {
		t.Fatalf("got %d, input %+v", accepted.Code, service.input)
	}

	malformed := httptest.NewRecorder()
	handler.ServeHTTP(malformed, httptest.NewRequest(http.MethodPost, "/v1/uptime/results", strings.NewReader(`{"region":`)))
	if malformed.Code != http.StatusBadRequest {
		t.Fatalf("got %d", malformed.Code)
	}
}
