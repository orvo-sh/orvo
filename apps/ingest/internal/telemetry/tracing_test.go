package telemetry

import (
	"context"
	"io"
	"log/slog"
	"testing"
	"time"

	"github.com/nats-io/nats.go"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/models"
	appotel "github.com/orvo-sh/orvo/apps/ingest/internal/otel"
	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/propagation"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/sdk/trace/tracetest"
	"go.opentelemetry.io/otel/trace"
)

type deliverFunc func(context.Context, Envelope) error

func (f deliverFunc) Deliver(ctx context.Context, e Envelope) error { return f(ctx, e) }

func withRecordingTracer(t *testing.T) *tracetest.SpanRecorder {
	t.Helper()
	recorder := tracetest.NewSpanRecorder()
	provider := sdktrace.NewTracerProvider(sdktrace.WithSpanProcessor(recorder))
	previousProvider, previousPropagator := otel.GetTracerProvider(), otel.GetTextMapPropagator()
	otel.SetTracerProvider(provider)
	otel.SetTextMapPropagator(propagation.TraceContext{})
	t.Cleanup(func() {
		_ = provider.Shutdown(context.Background())
		otel.SetTracerProvider(previousProvider)
		otel.SetTextMapPropagator(previousPropagator)
	})
	return recorder
}

func testMessage(t *testing.T, header nats.Header) *nats.Msg {
	t.Helper()
	now := time.Now().UTC()
	data, err := Encode(Envelope{Version: Version, ID: "receipt-1", AppID: "app-1", OrganizationID: "org-1", Signal: "logs", PeriodStart: now, ReceivedAt: now, Logs: &models.LogsMessage{MessageMeta: models.MessageMeta{AppID: "app-1"}}})
	if err != nil {
		t.Fatal(err)
	}
	header.Set(nats.MsgIdHdr, "receipt-1")
	return &nats.Msg{Subject: Subject, Header: header, Data: data}
}

// The service map draws ingest -> writer only when the writer's Consumer span is
// the child of the ingest Producer span, carried across NATS in message headers.
func TestConsumerSpanContinuesProducerTrace(t *testing.T) {
	recorder := withRecordingTracer(t)
	producerCtx, producer := tracer().Start(context.Background(), "send "+Subject, trace.WithSpanKind(trace.SpanKindProducer))
	header := nats.Header{}
	injectContext(producerCtx, header)
	producer.End()
	if header.Get(SelfTelemetryHeader) != "" {
		t.Fatal("ordinary telemetry must not be marked as self-telemetry")
	}

	// The broker delivers W3C keys in lowercase; extraction must not depend on case.
	if header.Get("traceparent") == "" {
		t.Fatalf("traceparent must be written under its W3C key, got %v", header)
	}
	header = nats.Header{"TRACEPARENT": header["traceparent"]}

	var deliveredIn trace.SpanContext
	w := writerRun{q: &Queue{}, logger: slog.New(slog.NewTextHandler(io.Discard, nil)), progressEvery: time.Second}
	w.deliver = deliverFunc(func(ctx context.Context, _ Envelope) error {
		deliveredIn = trace.SpanContextFromContext(ctx)
		return nil
	})
	w.run(context.Background(), []*nats.Msg{testMessage(t, header)})

	var consumer sdktrace.ReadOnlySpan
	for _, span := range recorder.Ended() {
		if span.SpanKind() == trace.SpanKindConsumer {
			consumer = span
		}
	}
	if consumer == nil {
		t.Fatal("no consumer span recorded")
	}
	if consumer.Parent().SpanID() != producer.SpanContext().SpanID() || consumer.SpanContext().TraceID() != producer.SpanContext().TraceID() {
		t.Fatalf("consumer span is not the child of the producer span: parent %s, want %s", consumer.Parent().SpanID(), producer.SpanContext().SpanID())
	}
	if deliveredIn.SpanID() != consumer.SpanContext().SpanID() {
		t.Fatal("delivery must run inside the consumer span so database spans nest under it")
	}
	attrs := map[string]string{}
	for _, kv := range consumer.Attributes() {
		attrs[string(kv.Key)] = kv.Value.Emit()
	}
	if attrs["messaging.system"] != "nats" || attrs["messaging.destination.name"] != Subject || attrs["messaging.message.id"] != "receipt-1" || attrs["orvo.telemetry.signal"] != "logs" {
		t.Fatalf("unexpected consumer attributes: %v", attrs)
	}
}

// Self-telemetry must stay self-telemetry on the far side of the broker, or the
// writer would trace and log Orvo's own telemetry back into the queue.
func TestSelfTelemetryMarkerCrossesBroker(t *testing.T) {
	withRecordingTracer(t)
	header := nats.Header{}
	injectContext(appotel.WithSelfTelemetry(context.Background()), header)
	if header.Get(SelfTelemetryHeader) != "true" {
		t.Fatal("self-telemetry marker was not written to the message headers")
	}

	marked := false
	w := writerRun{q: &Queue{}, logger: slog.New(slog.NewTextHandler(io.Discard, nil)), progressEvery: time.Second}
	w.deliver = deliverFunc(func(ctx context.Context, _ Envelope) error {
		marked = appotel.IsSelfTelemetry(ctx)
		return nil
	})
	w.run(context.Background(), []*nats.Msg{testMessage(t, header)})
	if !marked {
		t.Fatal("writer delivery context lost the self-telemetry marker")
	}
}
