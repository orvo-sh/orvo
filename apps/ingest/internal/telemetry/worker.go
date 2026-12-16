package telemetry

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"github.com/nats-io/nats.go"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/codes"
	"go.opentelemetry.io/otel/trace"
)

type Deliverer interface {
	Deliver(context.Context, Envelope) error
}

// All replicas bind to the same durable pull consumer. Each fetch is bounded
// to one envelope; delivery splits that envelope into bounded CH row batches.
func (q *Queue) RunWriter(ctx context.Context, logger *slog.Logger, deliver Deliverer) error {
	sub, err := q.JS.PullSubscribe(Subject, Consumer, nats.Bind(Stream, Consumer))
	if err != nil {
		return errors.New("bind telemetry consumer failed")
	}
	defer sub.Unsubscribe()
	for ctx.Err() == nil {
		messages, err := sub.Fetch(1, nats.MaxWait(time.Second))
		if errors.Is(err, nats.ErrTimeout) {
			continue
		}
		if err != nil {
			if !q.Conn.IsClosed() {
				select {
				case <-ctx.Done():
					return nil
				case <-time.After(time.Second):
					continue
				}
			}
			return errors.New("telemetry consumer connection closed")
		}
		for _, m := range messages {
			if ctx.Err() != nil {
				_ = m.Nak()
				return nil
			}
			q.process(ctx, logger, deliver, m)
		}
	}
	return nil
}

// process handles one fetched envelope inside a Consumer span. The span is the
// child of the ingest Producer span carried in the message headers, which is what
// draws the orvo-ingest -> orvo-telemetry-writer edge on the service map.
func (q *Queue) process(ctx context.Context, logger *slog.Logger, deliver Deliverer, m *nats.Msg) {
	// A SIGTERM stops new fetches but lets the admitted delivery finish.
	msgCtx := extractContext(context.WithoutCancel(ctx), m.Header)
	attrs := []attribute.KeyValue{
		attribute.String("messaging.operation.type", "process"),
		attribute.String("messaging.operation.name", "process"),
		attribute.String("messaging.consumer.group.name", Consumer),
		attribute.Int("messaging.message.body.size", len(m.Data)),
	}
	metadata, _ := m.Metadata()
	attempt := uint64(1)
	if metadata != nil {
		attempt = metadata.NumDelivered
		attrs = append(attrs,
			attribute.Int64("messaging.nats.stream.sequence", int64(metadata.Sequence.Stream)),
			attribute.Int64("messaging.nats.delivery_count", int64(attempt)))
	}
	if id := m.Header.Get(nats.MsgIdHdr); id != "" {
		attrs = append(attrs, attribute.String("messaging.message.id", id))
	}
	msgCtx, span := tracer().Start(msgCtx, "process "+Subject,
		trace.WithSpanKind(trace.SpanKindConsumer),
		trace.WithAttributes(brokerAttributes(q.Conn)...),
		trace.WithAttributes(attrs...))
	defer span.End()

	e, err := Decode(m.Data)
	if err != nil {
		// Never ACK or Term malformed/unknown-version envelopes: retain their
		// payload in JetStream for inspection/replay after a compatible release.
		span.SetStatus(codes.Error, "invalid envelope")
		logger.ErrorContext(msgCtx, "RunWriter: envelope quarantined in stream", "failure_code", "invalid_envelope")
		_ = m.NakWithDelay(time.Hour)
		return
	}
	span.SetAttributes(
		attribute.String("orvo.telemetry.signal", e.Signal),
		attribute.String("orvo.app_id", e.AppID),
	)
	deliveryCtx, cancel := context.WithTimeout(msgCtx, 45*time.Second)
	done := make(chan struct{})
	go func() {
		ticker := time.NewTicker(10 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-done:
				return
			case <-deliveryCtx.Done():
				return
			case <-ticker.C:
				_ = m.InProgress()
			}
		}
	}()
	err = deliver.Deliver(deliveryCtx, e)
	close(done)
	cancel()
	if err != nil {
		delay := time.Second * time.Duration(1<<min(attempt-1, 6))
		span.SetStatus(codes.Error, "delivery deferred")
		logger.WarnContext(msgCtx, "RunWriter: delivery deferred", "receipt_id", e.ID, "signal", e.Signal, "retry_after", delay, "failure_code", "delivery_failed")
		_ = m.NakWithDelay(delay)
		return
	}
	if err := m.AckSync(nats.AckWait(5 * time.Second)); err != nil {
		span.SetStatus(codes.Error, "acknowledgement not confirmed")
		logger.WarnContext(msgCtx, "RunWriter: acknowledgement not confirmed", "receipt_id", e.ID)
	}
}
