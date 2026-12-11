package otel

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	otelapi "go.opentelemetry.io/otel"
	otellog "go.opentelemetry.io/otel/log"
	"go.opentelemetry.io/otel/log/global"
	logspb "go.opentelemetry.io/proto/otlp/collector/logs/v1"
	tracepb "go.opentelemetry.io/proto/otlp/collector/trace/v1"
	commonpb "go.opentelemetry.io/proto/otlp/common/v1"
	"google.golang.org/protobuf/proto"
)

func TestSelfTelemetryExportsTheRunningBuild(t *testing.T) {
	const version = "9f82c1a4e7b6d5c3a2f1098e7d6c5b4a3f2e1d0c"
	type export struct {
		path  string
		attrs []*commonpb.KeyValue
	}
	received := make(chan export, 4)
	collector := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, err := io.ReadAll(r.Body)
		if err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		var attrs []*commonpb.KeyValue
		switch r.URL.Path {
		case "/v1/traces":
			var request tracepb.ExportTraceServiceRequest
			if proto.Unmarshal(body, &request) == nil && len(request.GetResourceSpans()) == 1 {
				attrs = request.GetResourceSpans()[0].GetResource().GetAttributes()
			}
		case "/v1/logs":
			var request logspb.ExportLogsServiceRequest
			if proto.Unmarshal(body, &request) == nil && len(request.GetResourceLogs()) == 1 {
				attrs = request.GetResourceLogs()[0].GetResource().GetAttributes()
			}
		}
		received <- export{r.URL.Path, attrs}
		w.Header().Set("Content-Type", "application/x-protobuf")
		w.WriteHeader(http.StatusOK)
	}))
	defer collector.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	stop, err := Init(ctx, Config{
		ServiceName: "orvo-ingest", Environment: "production", Version: version, Endpoint: collector.URL,
	})
	if err != nil {
		t.Fatal(err)
	}
	_, span := otelapi.Tracer("test").Start(ctx, "ingest request")
	span.End()
	var logRecord otellog.Record
	logRecord.SetBody(otellog.StringValue("ingestion completed"))
	global.GetLoggerProvider().Logger("test").Emit(ctx, logRecord)
	if err := stop(ctx); err != nil {
		t.Fatal(err)
	}
	close(received)

	checked := map[string]bool{}
	for record := range received {
		checked[record.path] = true
		attrs := map[string]string{}
		for _, entry := range record.attrs {
			attrs[entry.GetKey()] = entry.GetValue().GetStringValue()
		}
		if attrs["service.version"] != version || attrs["service.name"] != "orvo-ingest" ||
			attrs["deployment.environment.name"] != "production" {
			t.Errorf("%s export has wrong resource: %v", record.path, attrs)
		}
	}
	if !checked["/v1/traces"] || !checked["/v1/logs"] {
		t.Fatalf("expected a trace and log export, got %v", checked)
	}
}
