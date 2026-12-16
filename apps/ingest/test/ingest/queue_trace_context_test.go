package ingest_test

import (
	"context"
	"testing"
	"time"

	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/models"
	"github.com/orvo-sh/orvo/apps/ingest/internal/telemetry"
	"github.com/orvo-sh/orvo/apps/ingest/test"
	"github.com/testcontainers/testcontainers-go"
	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/propagation"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/sdk/trace/tracetest"
	"go.opentelemetry.io/otel/trace"
)

type deliverFunc func(context.Context, telemetry.Envelope) error

func (f deliverFunc) Deliver(ctx context.Context, e telemetry.Envelope) error { return f(ctx, e) }

// Through a real broker: the writer's Consumer span must continue the ingest
// request's trace as the child of the Producer span. This is what connects
// orvo-ingest -> NATS -> orvo-telemetry-writer on the service map.
func TestQueueCarriesTraceContextToWriter(t *testing.T) {
	t.Setenv("TESTCONTAINERS_RYUK_DISABLED", "true")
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

	test.WithTelemetryQueue(t, func(q *telemetry.Queue, _ testcontainers.Container, _ telemetry.QueueConfig) {
		ctx := context.Background()
		// A core subscriber sees the message exactly as the broker delivers it.
		raw, err := q.Conn.SubscribeSync(telemetry.Subject)
		if err != nil {
			t.Fatal(err)
		}
		defer raw.Unsubscribe()

		requestCtx, request := provider.Tracer("test").Start(ctx, "POST /v1/logs", trace.WithSpanKind(trace.SpanKindServer))
		now := time.Now().UTC()
		envelope := telemetry.Envelope{Version: telemetry.Version, ID: "trace-context-receipt", AppID: "app-1", OrganizationID: "org-1", Signal: "logs", PeriodStart: now, ReceivedAt: now, Logs: &models.LogsMessage{MessageMeta: models.MessageMeta{AppID: "app-1"}}}
		if err := q.Publish(requestCtx, envelope); err != nil {
			t.Fatal(err)
		}
		request.End()
		if m, err := raw.NextMsg(5 * time.Second); err != nil {
			t.Fatalf("broker did not deliver the published message: %v", err)
		} else {
			t.Logf("headers delivered by the broker: %v", m.Header)
		}

		delivered := make(chan trace.SpanContext, 1)
		runCtx, stop := context.WithCancel(ctx)
		done := make(chan error, 1)
		go func() {
			done <- q.RunWriter(runCtx, test.NewLogger(t), deliverFunc(func(ctx context.Context, _ telemetry.Envelope) error {
				delivered <- trace.SpanContextFromContext(ctx)
				return nil
			}))
		}()
		var deliveredIn trace.SpanContext
		select {
		case deliveredIn = <-delivered:
		case <-time.After(20 * time.Second):
			t.Fatal("writer did not deliver the envelope")
		}
		stop()
		<-done

		var producer, consumer sdktrace.ReadOnlySpan
		for _, span := range recorder.Ended() {
			switch span.SpanKind() {
			case trace.SpanKindProducer:
				producer = span
			case trace.SpanKindConsumer:
				consumer = span
			}
		}
		if producer == nil || consumer == nil {
			t.Fatalf("expected producer and consumer spans, got producer=%v consumer=%v", producer != nil, consumer != nil)
		}
		if producer.Parent().SpanID() != request.SpanContext().SpanID() {
			t.Fatal("producer span is not the child of the request span")
		}
		if consumer.SpanContext().TraceID() != producer.SpanContext().TraceID() || consumer.Parent().SpanID() != producer.SpanContext().SpanID() {
			t.Fatalf("consumer span does not continue the producer: consumer trace %s parent %s, producer trace %s span %s",
				consumer.SpanContext().TraceID(), consumer.Parent().SpanID(), producer.SpanContext().TraceID(), producer.SpanContext().SpanID())
		}
		if deliveredIn.SpanID() != consumer.SpanContext().SpanID() {
			t.Fatal("delivery must run inside the consumer span")
		}
	})
}
