package clickhouse

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"

	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/sdk/trace/tracetest"
)

func TestBridgeSpanReportsConfiguredEndpointWithoutCredentials(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusOK) }))
	defer server.Close()
	endpoint, err := url.Parse(server.URL)
	if err != nil {
		t.Fatal(err)
	}
	endpoint.User = url.UserPassword("test-user", "test-password")
	client, err := NewHTTPBridge(context.Background(), endpoint.String())
	if err != nil {
		t.Fatal(err)
	}
	recorder := tracetest.NewSpanRecorder()
	provider := sdktrace.NewTracerProvider(sdktrace.WithSpanProcessor(recorder))
	defer provider.Shutdown(context.Background())
	client.tracer = provider.Tracer("test")
	_, span := client.startSpan(context.Background(), "clickhouse.insert", "traces_raw", 1)
	span.End()
	attributes := map[string]any{}
	for _, attribute := range recorder.Ended()[0].Attributes() {
		attributes[string(attribute.Key)] = attribute.Value.AsInterface()
	}
	if attributes["server.address"] != endpoint.Hostname() {
		t.Fatalf("wrong server address: %v", attributes["server.address"])
	}
	if attributes["server.port"] == nil {
		t.Fatal("missing server port")
	}
	for _, key := range []string{"url.full", "db.connection_string", "user.name"} {
		if _, exists := attributes[key]; exists {
			t.Fatalf("unexpected connection detail: %s", key)
		}
	}
}
