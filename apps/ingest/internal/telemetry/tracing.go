package telemetry

import (
	"context"
	"net"
	"net/url"
	"strconv"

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

// injectContext writes W3C trace context and the self-telemetry marker into
// outgoing message headers.
func injectContext(ctx context.Context, header nats.Header) {
	if appotel.IsSelfTelemetry(ctx) {
		header.Set(SelfTelemetryHeader, "true")
	}
	otel.GetTextMapPropagator().Inject(ctx, propagation.HeaderCarrier(header))
}

// extractContext restores the producer's trace context and self-telemetry
// marker from an incoming message.
func extractContext(ctx context.Context, header nats.Header) context.Context {
	ctx = otel.GetTextMapPropagator().Extract(ctx, propagation.HeaderCarrier(header))
	if header.Get(SelfTelemetryHeader) == "true" {
		ctx = appotel.WithSelfTelemetry(ctx)
	}
	return ctx
}
