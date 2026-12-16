package telemetry

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/nats-io/nats.go"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/codes"
	"go.opentelemetry.io/otel/trace"
)

const Stream = "ORVO_TELEMETRY"
const Consumer = "telemetry-writer-v1"
const Subject = "orvo.telemetry.v1"

type QueueConfig struct {
	URL      string
	User     string
	Password string
}

type Queue struct {
	Conn *nats.Conn
	JS   nats.JetStreamContext
}

func Connect(ctx context.Context, config QueueConfig) (*Queue, error) {
	if config.URL == "" {
		return nil, errors.New("NATS_URL is required")
	}
	conn, err := nats.Connect(config.URL, nats.UserInfo(config.User, config.Password), nats.Name("orvo-telemetry"), nats.Timeout(5*time.Second), nats.MaxReconnects(-1), nats.ReconnectWait(time.Second), nats.ReconnectBufSize(0))
	if err != nil {
		return nil, errors.New("connect to telemetry broker failed")
	}
	js, err := conn.JetStream(nats.MaxWait(5 * time.Second))
	if err != nil {
		conn.Close()
		return nil, errors.New("initialize JetStream failed")
	}
	q := &Queue{Conn: conn, JS: js}
	return q, nil
}

// CheckDependencies is read-only. Runtime replicas never create/update broker
// assets or compare infrastructure sizing to process-local settings.
func (q *Queue) CheckDependencies(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	if !q.Conn.IsConnected() {
		return errors.New("telemetry broker disconnected")
	}
	stream, err := q.JS.StreamInfo(Stream, nats.Context(ctx))
	if err != nil {
		return errors.New("telemetry stream unavailable; run queue provisioning")
	}
	if err := validateStream(stream.Config); err != nil {
		return err
	}
	consumer, err := q.JS.ConsumerInfo(Stream, Consumer, nats.Context(ctx))
	if err != nil {
		return errors.New("telemetry consumer unavailable; run queue provisioning")
	}
	return validateConsumer(consumer.Config)
}

func validateStream(c nats.StreamConfig) error {
	if c.Name != Stream || c.Storage != nats.FileStorage || c.Retention != nats.WorkQueuePolicy || c.Discard != nats.DiscardNew || c.MaxAge != 0 || c.MaxMsgsPerSubject > 0 || c.NoAck || c.Sealed {
		return errors.New("telemetry stream has unsafe delivery/retention settings")
	}
	found := false
	for _, subject := range c.Subjects {
		if subject == Subject {
			found = true
		}
	}
	if !found {
		return errors.New("telemetry stream does not include the telemetry subject")
	}
	return nil
}

func validateConsumer(c nats.ConsumerConfig) error {
	if c.Durable != Consumer || c.AckPolicy != nats.AckExplicitPolicy || c.FilterSubject != Subject || c.DeliverSubject != "" || c.MaxDeliver != -1 || c.AckWait < 30*time.Second || c.InactiveThreshold != 0 || c.HeadersOnly {
		return errors.New("telemetry consumer has unsafe delivery settings")
	}
	return nil
}

func (q *Queue) Publish(ctx context.Context, e Envelope) error {
	b, err := Encode(e)
	if err != nil {
		return err
	}
	// A Producer span with messaging.system lets the service map link ingest to
	// the writer (or show NATS as a dependency while no writer has consumed it).
	ctx, span := tracer().Start(ctx, "send "+Subject,
		trace.WithSpanKind(trace.SpanKindProducer),
		trace.WithAttributes(brokerAttributes(q.Conn)...),
		trace.WithAttributes(
			attribute.String("messaging.operation.type", "send"),
			attribute.String("messaging.operation.name", "publish"),
			attribute.String("messaging.message.id", e.ID),
			attribute.Int("messaging.message.body.size", len(b)),
			attribute.String("orvo.telemetry.signal", e.Signal),
		))
	defer span.End()
	m := nats.NewMsg(Subject)
	m.Data = b
	m.Header.Set(nats.MsgIdHdr, e.ID)
	injectContext(ctx, m.Header)
	// Passing a context overrides JetStream's MaxWait. HTTP request contexts
	// normally have no deadline, so bound an unresponsive broker explicitly.
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	ack, err := q.JS.PublishMsg(m, nats.Context(ctx))
	if err != nil {
		span.SetStatus(codes.Error, "telemetry publish was not confirmed")
		return errors.New("telemetry publish was not confirmed")
	}
	if ack.Stream != Stream {
		span.SetStatus(codes.Error, "telemetry publish confirmed by unexpected stream")
		return fmt.Errorf("telemetry publish confirmed by unexpected stream")
	}
	span.SetAttributes(attribute.Int64("messaging.nats.stream.sequence", int64(ack.Sequence)))
	if ack.Duplicate {
		span.SetAttributes(attribute.Bool("messaging.nats.duplicate", true))
	}
	return nil
}

func (q *Queue) Ready(ctx context.Context) error {
	if err := q.CheckDependencies(ctx); err != nil {
		return err
	}
	info, err := q.JS.StreamInfo(Stream, nats.Context(ctx))
	if err != nil {
		return errors.New("telemetry stream unavailable")
	}
	if (info.Config.MaxMsgs > 0 && info.State.Msgs >= uint64(info.Config.MaxMsgs)) || (info.Config.MaxBytes > 0 && info.State.Bytes >= uint64(info.Config.MaxBytes)) {
		return errors.New("telemetry stream is full")
	}
	return nil
}

func (q *Queue) Close() { q.Conn.Close() }
