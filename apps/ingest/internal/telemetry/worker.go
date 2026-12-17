package telemetry

import (
	"context"
	"errors"
	"log/slog"
	"sync"
	"time"

	"github.com/nats-io/nats.go"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/codes"
	"go.opentelemetry.io/otel/trace"
)

type Deliverer interface {
	Deliver(context.Context, Envelope) error
}

// BatchDeliverer is an optional extension for writers that can commit several
// envelopes in one PostgreSQL transaction. Per-envelope failures (validation,
// ownership, receipt conflict) are returned in the error slice without failing
// valid siblings; infrastructure failures return a non-nil batch error.
type BatchDeliverer interface {
	DeliverBatch(context.Context, []Envelope) ([]error, error)
}

const (
	// Leaves one of the default four PostgreSQL connections for readiness.
	DefaultWriterConcurrency = 3
	// Each concurrent delivery holds one PostgreSQL and one ClickHouse
	// connection, so this also bounds connection use per writer.
	MaxWriterConcurrency       = 16
	DefaultWriterBatchSize     = 16
	MaxWriterBatchSize         = 64
	DefaultWriterMaxBatchBytes = 2 * 1024 * 1024

	deliveryTimeout = 45 * time.Second
	ackTimeout      = 5 * time.Second
	progressEvery   = 10 * time.Second
)

type WriterOptions struct {
	Concurrency   int
	BatchSize     int
	MaxBatchBytes int
}

func DefaultWriterOptions() WriterOptions {
	return WriterOptions{Concurrency: DefaultWriterConcurrency, BatchSize: DefaultWriterBatchSize, MaxBatchBytes: DefaultWriterMaxBatchBytes}
}

func (o WriterOptions) normalize() WriterOptions {
	if o.Concurrency <= 0 {
		o.Concurrency = DefaultWriterConcurrency
	}
	o.Concurrency = min(o.Concurrency, MaxWriterConcurrency)
	if o.BatchSize <= 0 {
		o.BatchSize = DefaultWriterBatchSize
	}
	o.BatchSize = min(o.BatchSize, MaxWriterBatchSize)
	if o.MaxBatchBytes <= 0 {
		o.MaxBatchBytes = DefaultWriterMaxBatchBytes
	}
	o.MaxBatchBytes = min(o.MaxBatchBytes, MaxEnvelopeBytes)
	return o
}

// All replicas bind to the same durable pull consumer.
func (q *Queue) RunWriter(ctx context.Context, logger *slog.Logger, deliver Deliverer) error {
	return q.RunWriterWithOptions(ctx, logger, deliver, DefaultWriterOptions())
}

// RunWriterWithOptions runs up to Concurrency deliveries at once. A worker slot
// is taken before each fetch, and a slot only fetches more messages while the
// stream reports a backlog, within MaxBatchBytes (or one larger envelope), so
// nothing waits unprotected for another slot. There is no linger delay when the stream is quiet.
func (q *Queue) RunWriterWithOptions(ctx context.Context, logger *slog.Logger, deliver Deliverer, opts WriterOptions) error {
	opts = opts.normalize()
	sub, err := q.JS.PullSubscribe(Subject, Consumer, nats.Bind(Stream, Consumer))
	if err != nil {
		return errors.New("bind telemetry consumer failed")
	}
	defer sub.Unsubscribe()

	w := writerRun{q: q, logger: logger, deliver: deliver, progressEvery: progressEvery}
	w.batch, _ = deliver.(BatchDeliverer)
	fill := fillLimits{count: opts.BatchSize - 1, bytes: opts.MaxBatchBytes}
	if w.batch == nil {
		fill.count = 0
	}
	if info, err := q.JS.ConsumerInfo(Stream, Consumer); err == nil {
		// Keep fetched messages inside AckWait even when a consumer is
		// provisioned with a shorter AckWait than the default.
		if info.Config.AckWait > 0 {
			w.progressEvery = min(progressEvery, info.Config.AckWait/3)
		}
		// A broker still provisioned with max_batch=1 rejects batch fetches;
		// such a writer delivers one envelope per slot.
		if info.Config.MaxRequestBatch > 0 {
			fill.count = min(fill.count, info.Config.MaxRequestBatch)
		}
		if info.Config.MaxRequestMaxBytes > 0 {
			fill.bytes = min(fill.bytes, info.Config.MaxRequestMaxBytes)
		}
	} else {
		fill.count = 0
	}

	sem := make(chan struct{}, opts.Concurrency)
	var wg sync.WaitGroup
	defer wg.Wait()
	for ctx.Err() == nil {
		select {
		case <-ctx.Done():
			return nil
		case sem <- struct{}{}:
		}
		// select picks randomly when both are ready; never fetch after SIGTERM.
		if ctx.Err() != nil {
			<-sem
			return nil
		}
		messages, err := sub.Fetch(1, nats.MaxWait(time.Second))
		if err != nil {
			<-sem
			if errors.Is(err, nats.ErrTimeout) {
				continue
			}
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
		if batchable(messages[0]) {
			messages = fill.take(ctx, sub, messages)
		}
		wg.Add(1)
		go func() {
			defer wg.Done()
			defer func() { <-sem }()
			w.run(ctx, messages)
		}()
	}
	return nil
}

type fillLimits struct{ count, bytes int }

// take adds only messages that are already queued, in one no_wait request
// that the server ends itself, so no reply can arrive after the slot stops
// listening and wait there without a lease. nats.go sends no_wait only for a
// batch of two or more, so a smaller limit disables filling. If the backlog
// count was stale and nothing is queued, nats.go falls back to a waiting
// request; the short wait bounds that delay, and its reply can only arrive
// late in the last 20ms before the request expires. max_bytes keeps the
// extra messages within the batch byte budget.
func (f fillLimits) take(ctx context.Context, sub *nats.Subscription, messages []*nats.Msg) []*nats.Msg {
	room := f.bytes - len(messages[0].Data)
	meta, err := messages[0].Metadata()
	if f.count < 2 || room <= 0 || err != nil || meta.NumPending == 0 || ctx.Err() != nil {
		return messages
	}
	more, _ := sub.Fetch(f.count, nats.PullMaxBytes(room), nats.MaxWait(200*time.Millisecond))
	return append(messages, more...)
}

// Redelivered messages are delivered alone so an envelope that keeps failing
// only delays itself, not whichever envelopes it was batched with.
func batchable(m *nats.Msg) bool {
	if m.Header.Get(SelfTelemetryHeader) == "true" {
		return false
	}
	meta, err := m.Metadata()
	return err == nil && meta.NumDelivered == 1
}

type writerRun struct {
	q             *Queue
	logger        *slog.Logger
	deliver       Deliverer
	batch         BatchDeliverer
	progressEvery time.Duration
}

// inFlight sends InProgress for every fetched message until it is settled.
// Settling takes the same lock, so no progress update can follow a NAK and
// reset its redelivery delay.
type inFlight struct {
	mu      sync.Mutex
	pending map[*nats.Msg]bool
}

func (f *inFlight) settle(m *nats.Msg) {
	f.mu.Lock()
	delete(f.pending, m)
	f.mu.Unlock()
}

func (f *inFlight) keepAlive(every time.Duration, stop <-chan struct{}) {
	ticker := time.NewTicker(every)
	defer ticker.Stop()
	for {
		select {
		case <-stop:
			return
		case <-ticker.C:
			f.mu.Lock()
			for m := range f.pending {
				_ = m.InProgress()
			}
			f.mu.Unlock()
		}
	}
}

// run settles every message in one slot. Once shutdown starts, no new delivery
// begins: messages that haven't started are NAKed for immediate redelivery, so
// shutdown waits for at most one delivery and its acknowledgement.
func (w writerRun) run(ctx context.Context, messages []*nats.Msg) {
	flight := &inFlight{pending: make(map[*nats.Msg]bool, len(messages))}
	for _, m := range messages {
		flight.pending[m] = true
	}
	stop := make(chan struct{})
	defer close(stop)
	go flight.keepAlive(w.progressEvery, stop)

	var batch []started
	var singles []*nats.Msg
	seen := make(map[string]bool, len(messages))
	for _, m := range messages {
		if len(messages) == 1 || w.batch == nil || !batchable(m) {
			singles = append(singles, m)
			continue
		}
		e, err := Decode(m.Data)
		if err != nil || seen[e.ID] {
			// process quarantines invalid envelopes; a repeated receipt ID runs
			// alone after the batch has committed.
			singles = append(singles, m)
			continue
		}
		seen[e.ID] = true
		batch = append(batch, w.start(ctx, m, e))
	}

	if len(batch) > 0 {
		if ctx.Err() != nil {
			for _, s := range batch {
				flight.settle(s.msg)
				_ = s.msg.Nak()
				s.span.End()
			}
		} else {
			w.processBatch(flight, batch)
		}
	}
	for _, m := range singles {
		if ctx.Err() != nil {
			flight.settle(m)
			_ = m.Nak()
			continue
		}
		w.process(ctx, flight, m)
	}
}

type started struct {
	msg     *nats.Msg
	env     Envelope
	msgCtx  context.Context
	span    trace.Span
	attempt uint64
}

func (w writerRun) start(ctx context.Context, m *nats.Msg, e Envelope) started {
	msgCtx, span, attempt := w.q.startMessageSpan(ctx, m)
	span.SetAttributes(
		attribute.String("orvo.telemetry.signal", e.Signal),
		attribute.String("orvo.app_id", e.AppID),
	)
	return started{msg: m, env: e, msgCtx: msgCtx, span: span, attempt: attempt}
}

func (q *Queue) startMessageSpan(ctx context.Context, m *nats.Msg) (context.Context, trace.Span, uint64) {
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
	return msgCtx, span, attempt
}

// process handles one fetched envelope inside a Consumer span. The span is the
// child of the ingest Producer span carried in the message headers, which is what
// draws the orvo-ingest -> orvo-telemetry-writer edge on the service map.
func (w writerRun) process(ctx context.Context, flight *inFlight, m *nats.Msg) {
	e, err := Decode(m.Data)
	if err != nil {
		msgCtx, span, _ := w.q.startMessageSpan(ctx, m)
		defer span.End()
		// Never ACK or Term malformed/unknown-version envelopes: retain their
		// payload in JetStream for inspection/replay after a compatible release.
		span.SetStatus(codes.Error, "invalid envelope")
		w.logger.ErrorContext(msgCtx, "RunWriter: envelope quarantined in stream", "failure_code", "invalid_envelope")
		flight.settle(m)
		_ = m.NakWithDelay(time.Hour)
		return
	}
	s := w.start(ctx, m, e)
	defer s.span.End()
	deliveryCtx, cancel := context.WithTimeout(s.msgCtx, deliveryTimeout)
	err = w.deliver.Deliver(deliveryCtx, e)
	cancel()
	w.settle(flight, s, err)
}

// processBatch commits the batch in one delivery. After an infrastructure
// error every envelope is retried, and each retry is delivered alone.
func (w writerRun) processBatch(flight *inFlight, batch []started) {
	envelopes := make([]Envelope, len(batch))
	for i, s := range batch {
		envelopes[i] = s.env
	}
	deliveryCtx, cancel := context.WithTimeout(batch[0].msgCtx, deliveryTimeout)
	perErr, batchErr := w.batch.DeliverBatch(deliveryCtx, envelopes)
	cancel()
	if batchErr == nil && len(perErr) != len(batch) {
		batchErr = errors.New("batch delivery returned no outcome for some envelopes")
	}
	var wg sync.WaitGroup
	for i, s := range batch {
		err := batchErr
		if err == nil {
			err = perErr[i]
		}
		wg.Add(1)
		go func() {
			defer wg.Done()
			defer s.span.End()
			w.settle(flight, s, err)
		}()
	}
	wg.Wait()
}

func (w writerRun) settle(flight *inFlight, s started, err error) {
	flight.settle(s.msg)
	if err != nil {
		delay := time.Second * time.Duration(1<<min(s.attempt-1, 6))
		s.span.SetStatus(codes.Error, "delivery deferred")
		w.logger.WarnContext(s.msgCtx, "RunWriter: delivery deferred", "receipt_id", s.env.ID, "signal", s.env.Signal, "retry_after", delay, "failure_code", "delivery_failed")
		_ = s.msg.NakWithDelay(delay)
		return
	}
	if err := s.msg.AckSync(nats.AckWait(ackTimeout)); err != nil {
		s.span.SetStatus(codes.Error, "acknowledgement not confirmed")
		w.logger.WarnContext(s.msgCtx, "RunWriter: acknowledgement not confirmed", "receipt_id", s.env.ID)
	}
}
