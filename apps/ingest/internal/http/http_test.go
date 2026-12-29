package ingesthttp

import (
	"bytes"
	"context"
	"log/slog"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/errs"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/services/ingestservice"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/apperr"
	"go.opentelemetry.io/otel"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/sdk/trace/tracetest"
)

type failingHeartbeat struct{ ingestservice.Service }

func (failingHeartbeat) IngestHeartbeatCheckIn(context.Context, string) (time.Time, apperr.Error) {
	return time.Time{}, errs.ErrBillingRequired
}

func TestFailedHeartbeatDoesNotExportItsCredential(t *testing.T) {
	previous := otel.GetTracerProvider()
	exporter := tracetest.NewInMemoryExporter()
	provider := sdktrace.NewTracerProvider(sdktrace.WithSyncer(exporter))
	otel.SetTracerProvider(provider)
	defer func() { otel.SetTracerProvider(previous); _ = provider.Shutdown(context.Background()) }()
	var logs bytes.Buffer
	server, err := New(nil, failingHeartbeat{}, slog.New(slog.NewJSONHandler(&logs, nil)), Config{Host: "127.0.0.1", Port: "0"})
	if err != nil {
		t.Fatal(err)
	}
	defer server.listener.Close()
	request := httptest.NewRequest("GET", "/v1/heartbeats/synthetic-secret", nil)
	response := httptest.NewRecorder()
	server.httpServer.Handler.ServeHTTP(response, request)
	if response.Code < 400 {
		t.Fatalf("expected failed heartbeat, got %d", response.Code)
	}
	if strings.Contains(logs.String(), "synthetic-secret") {
		t.Fatal("heartbeat credential leaked into logs")
	}
	if !strings.Contains(logs.String(), "Request: request failed") {
		t.Fatal("failure was not logged")
	}
	server.httpServer.Handler.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest("GET", "/health", nil))
	spans := exporter.GetSpans()
	if len(spans) != 1 {
		t.Fatalf("expected only the credential-free health span, got %d", len(spans))
	}
	for _, span := range spans {
		for _, attr := range span.Attributes {
			if strings.Contains(attr.Value.Emit(), "synthetic-secret") {
				t.Fatal("heartbeat credential leaked into tracing")
			}
		}
	}
}
