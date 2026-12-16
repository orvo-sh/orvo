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

// Bound broker index memory as well as payload bytes on small hosts.
const MaxQueuedMessages int64 = 100000

type QueueConfig struct {
	URL      string
	User     string
	Password string
	MaxBytes int64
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

// The writer initializes a single shared work queue. Producers never change
// retention or consumer configuration. A conflicting existing stream fails closed.
func (q *Queue) Ensure(ctx context.Context, maxBytes int64) error {
	if maxBytes <= 0 {
		return errors.New("telemetry stream capacity must be positive")
	}
	info, err := q.JS.StreamInfo(Stream, nats.Context(ctx))
	if errors.Is(err, nats.ErrStreamNotFound) {
		info, err = q.JS.AddStream(&nats.StreamConfig{Name: Stream, Subjects: []string{Subject}, Storage: nats.FileStorage, Retention: nats.WorkQueuePolicy, Discard: nats.DiscardNew, MaxBytes: maxBytes, MaxMsgs: MaxQueuedMessages, MaxMsgSize: MaxEnvelopeBytes, MaxAge: 0, Replicas: 1, Duplicates: 10 * time.Minute}, nats.Context(ctx))
		if err != nil {
			info, err = q.JS.StreamInfo(Stream, nats.Context(ctx))
		}
	}
	if err != nil {
		return errors.New("initialize telemetry stream failed")
	}
	c := info.Config
	if c.Storage != nats.FileStorage || c.Retention != nats.WorkQueuePolicy || c.Discard != nats.DiscardNew || c.MaxAge != 0 || c.MaxBytes != maxBytes || c.MaxMsgs != MaxQueuedMessages || c.MaxMsgSize != MaxEnvelopeBytes || len(c.Subjects) != 1 || c.Subjects[0] != Subject {
		return errors.New("telemetry stream has incompatible retention or capacity; migrate explicitly")
	}
	consumer, err := q.JS.ConsumerInfo(Stream, Consumer, nats.Context(ctx))
	if errors.Is(err, nats.ErrConsumerNotFound) {
		consumer, err = q.JS.AddConsumer(Stream, &nats.ConsumerConfig{Durable: Consumer, AckPolicy: nats.AckExplicitPolicy, AckWait: time.Minute, MaxDeliver: -1, FilterSubject: Subject, MaxAckPending: 64, MaxRequestBatch: 1, MaxRequestExpires: 5 * time.Second}, nats.Context(ctx))
		if err != nil {
			consumer, err = q.JS.ConsumerInfo(Stream, Consumer, nats.Context(ctx))
		}
	}
	if err != nil {
		return errors.New("initialize telemetry consumer failed")
	}
	cc := consumer.Config
	if cc.AckPolicy != nats.AckExplicitPolicy || cc.FilterSubject != Subject || cc.DeliverSubject != "" || cc.MaxDeliver != -1 || cc.AckWait < 30*time.Second {
		return errors.New("telemetry consumer has incompatible delivery policy")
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
	if !q.Conn.IsConnected() {
		return errors.New("telemetry broker disconnected")
	}
	info, err := q.JS.StreamInfo(Stream, nats.Context(ctx))
	if err != nil {
		return errors.New("telemetry stream unavailable")
	}
	if info.Config.Discard != nats.DiscardNew || info.Config.MaxAge != 0 || info.Config.Storage != nats.FileStorage || info.State.Msgs >= uint64(MaxQueuedMessages) || int64(info.State.Bytes)+MaxEnvelopeBytes > info.Config.MaxBytes {
		return errors.New("telemetry stream not accepting safely")
	}
	return nil
}

func (q *Queue) Close() { q.Conn.Close() }
