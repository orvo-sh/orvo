package telemetry

import (
	"context"
	"errors"
	"fmt"

	"github.com/nats-io/nats.go"
)

// These are native JetStream configurations supplied by the infrastructure
// repository. In particular replica count, storage/message capacity, and consumer
// concurrency do not belong to either service's runtime configuration.
type ProvisionConfig struct {
	Stream   nats.StreamConfig   `json:"stream"`
	Consumer nats.ConsumerConfig `json:"consumer"`
}

func (q *Queue) Provision(ctx context.Context, config ProvisionConfig) error {
	if err := validateStream(config.Stream); err != nil {
		return err
	}
	if err := validateConsumer(config.Consumer); err != nil {
		return err
	}
	if config.Stream.Replicas < 1 || config.Stream.MaxBytes < 1 || config.Stream.MaxMsgs < 1 || config.Consumer.MaxAckPending < 1 {
		return errors.New("queue provisioning requires explicit positive replica, capacity, and concurrency settings")
	}
	existing, err := q.JS.StreamInfo(Stream, nats.Context(ctx))
	switch {
	case errors.Is(err, nats.ErrStreamNotFound):
		_, err = q.JS.AddStream(&config.Stream, nats.Context(ctx))
	case err == nil:
		// Updating limits must not truncate already accepted work. Never delete and
		// recreate a stream/consumer to apply sizing changes or change replica count.
		if existing.State.Bytes > uint64(config.Stream.MaxBytes) || existing.State.Msgs > uint64(config.Stream.MaxMsgs) {
			return errors.New("refusing to reduce queue capacity below pending telemetry")
		}
		if err = validateStream(existing.Config); err != nil {
			return err
		}
		_, err = q.JS.UpdateStream(&config.Stream, nats.Context(ctx))
	}
	if err != nil {
		return fmt.Errorf("provision telemetry stream: %w", err)
	}
	existingConsumer, err := q.JS.ConsumerInfo(Stream, Consumer, nats.Context(ctx))
	switch {
	case errors.Is(err, nats.ErrConsumerNotFound):
		_, err = q.JS.AddConsumer(Stream, &config.Consumer, nats.Context(ctx))
	case err == nil:
		if err = validateConsumer(existingConsumer.Config); err != nil {
			return err
		}
		_, err = q.JS.UpdateConsumer(Stream, &config.Consumer, nats.Context(ctx))
	}
	if err != nil {
		return fmt.Errorf("provision telemetry consumer: %w", err)
	}
	return q.CheckDependencies(ctx)
}
