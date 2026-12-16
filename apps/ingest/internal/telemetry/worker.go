package telemetry

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"github.com/nats-io/nats.go"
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
			e, err := Decode(m.Data)
			if err != nil {
				// Never ACK or Term malformed/unknown-version envelopes: retain their
				// payload in JetStream for inspection/replay after a compatible release.
				logger.Error("RunWriter: envelope quarantined in stream", "failure_code", "invalid_envelope")
				_ = m.NakWithDelay(time.Hour)
				continue
			}
			// A SIGTERM stops new fetches but lets the admitted delivery finish.
			deliveryCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 45*time.Second)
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
				metadata, _ := m.Metadata()
				attempt := uint64(1)
				if metadata != nil {
					attempt = metadata.NumDelivered
				}
				delay := time.Second * time.Duration(1<<min(attempt-1, 6))
				logger.Warn("RunWriter: delivery deferred", "receipt_id", e.ID, "signal", e.Signal, "retry_after", delay, "failure_code", "delivery_failed")
				_ = m.NakWithDelay(delay)
				continue
			}
			if err := m.AckSync(nats.AckWait(5 * time.Second)); err != nil {
				logger.Warn("RunWriter: acknowledgement not confirmed", "receipt_id", e.ID)
			}
		}
	}
	return nil
}
