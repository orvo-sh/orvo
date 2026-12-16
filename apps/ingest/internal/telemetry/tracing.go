package telemetry

import (
	"context"
	"net"
	"net/url"
	"strconv"
	"strings"

	"github.com/nats-io/nats.go"
	appotel "github.com/orvo-sh/orvo/apps/ingest/internal/otel"
	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/propagation"
	"go.opentelemetry.io/otel/trace"
)

const instrumentationName = "github.com/orvo-sh/orvo/apps/ingest/internal/telemetry"

// SelfTelemetryHeader carries the ingest API's self-telemetry marker across the
// broker. Without it, the writer would trace and log the delivery of Orvo's own
// telemetry, export that back to ingest, and feed the queue indefinitely.
const SelfTelemetryHeader = "Orvo-Self-Telemetry"

func tracer() trace.Tracer { return otel.Tracer(instrumentationName) }

// brokerAttributes identifies the broker the way the service map expects:
// messaging.system names the technology and server.address/port the instance.
func brokerAttributes(conn *nats.Conn) []attribute.KeyValue {
	attrs := []attribute.KeyValue{
		attribute.String("messaging.system", "nats"),
		attribute.String("messaging.destination.name", Subject),
	}
	if conn == nil {
		return attrs
	}
	parsed, err := url.Parse(conn.ConnectedUrl())
	if err != nil || parsed.Host == "" {
		return attrs
	}
	host, portText, err := net.SplitHostPort(parsed.Host)
	if err != nil {
		return append(attrs, attribute.String("server.address", parsed.Host))
	}
	attrs = append(attrs, attribute.String("server.address", host))
	if port, err := strconv.Atoi(portText); err == nil {
		attrs = append(attrs, attribute.Int("server.port", port))
	}
	return attrs
}

// headerCarrier adapts NATS headers for OpenTelemetry propagation. NATS headers
// are case-sensitive and the broker delivers W3C keys in lowercase
// ("traceparent"), so propagation.HeaderCarrier, which only looks up the
// canonical "Traceparent", silently finds nothing on the consumer side. Keys are
// written exactly as the propagator names them and read case-insensitively.
type headerCarrier nats.Header

var _ propagation.TextMapCarrier = headerCarrier{}

func (c headerCarrier) Get(key string) string {
	if values := c[key]; len(values) > 0 {
		return values[0]
	}
	for k, values := range c {
		if len(values) > 0 && strings.EqualFold(k, key) {
			return values[0]
		}
	}
	return ""
}

func (c headerCarrier) Set(key, value string) { c[key] = []string{value} }

func (c headerCarrier) Keys() []string {
	keys := make([]string, 0, len(c))
	for k := range c {
		keys = append(keys, k)
	}
	return keys
}

// injectContext writes W3C trace context and the self-telemetry marker into
// outgoing message headers.
func injectContext(ctx context.Context, header nats.Header) {
	if appotel.IsSelfTelemetry(ctx) {
		header.Set(SelfTelemetryHeader, "true")
	}
	otel.GetTextMapPropagator().Inject(ctx, headerCarrier(header))
}

// extractContext restores the producer's trace context and self-telemetry
// marker from an incoming message.
func extractContext(ctx context.Context, header nats.Header) context.Context {
	ctx = otel.GetTextMapPropagator().Extract(ctx, headerCarrier(header))
	if header.Get(SelfTelemetryHeader) == "true" {
		ctx = appotel.WithSelfTelemetry(ctx)
	}
	return ctx
}
