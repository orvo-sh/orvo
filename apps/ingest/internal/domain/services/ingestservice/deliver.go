package ingestservice

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/models"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/services/billingservice"
	"github.com/orvo-sh/orvo/apps/ingest/internal/infra/clickhouse"
	"github.com/orvo-sh/orvo/apps/ingest/internal/infra/postgres"
	"github.com/orvo-sh/orvo/apps/ingest/internal/telemetry"
	"log/slog"
)

type DeliveryService interface {
	Deliver(context.Context, telemetry.Envelope) error
}

func NewWriter(pg *postgres.Client, ch *clickhouse.Client, logger *slog.Logger) DeliveryService {
	return &service{postgres: pg, clickhouse: ch, logger: logger}
}

// Deliver serializes the same receipt across all writer replicas. App locks
// match deletion's lock order and remain held until the insert and accounting
// finish. Unrelated receipts don't hold the organization's usage lock during CH IO.
func (s *service) Deliver(ctx context.Context, e telemetry.Envelope) error {
	if err := e.Validate(); err != nil {
		return err
	}
	tx, err := s.postgres.Pool().Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(context.Background())
	var appID, organizationID string
	err = tx.QueryRow(ctx, `SELECT id,organization_id FROM app WHERE id=$1 FOR SHARE`, e.AppID).Scan(&appID, &organizationID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	} // Deliberately discard deleted apps.
	if err != nil {
		return err
	}
	if e.Signal != "heartbeats" && organizationID != e.OrganizationID {
		return errors.New("envelope organization does not own application")
	}
	_, err = tx.Exec(ctx, `INSERT INTO telemetry_delivery_receipt (id,app_id,organization_id,signal,accepted_bytes,period_start,received_at) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`, e.ID, e.AppID, e.OrganizationID, e.Signal, e.AcceptedBytes, nullableTime(e.PeriodStart), e.ReceivedAt)
	if err != nil {
		return err
	}
	var delivered *time.Time
	var existingApp, existingSignal string
	var existingBytes int64
	err = tx.QueryRow(ctx, `SELECT app_id,signal,accepted_bytes,delivered_at FROM telemetry_delivery_receipt WHERE id=$1 FOR UPDATE`, e.ID).Scan(&existingApp, &existingSignal, &existingBytes, &delivered)
	if err != nil {
		return err
	}
	if existingApp != e.AppID || existingSignal != e.Signal || existingBytes != e.AcceptedBytes {
		return errors.New("receipt identity conflicts with existing delivery")
	}
	if delivered != nil {
		return tx.Commit(ctx)
	}
	// The existing flush helpers use this transaction instead of opening another
	// one, preserving app-deletion fencing without consuming a second pool slot.
	ctx = context.WithValue(ctx, deliveryTxKey{}, tx)
	const size = 1000
	switch e.Signal {
	case "logs":
		for start := 0; start < len(e.Logs.Records); start += size {
			m := *e.Logs
			m.ID = fmt.Sprintf("%s/%d", e.ID, start)
			m.Records = m.Records[start:min(start+size, len(m.Records))]
			if err = s.flushLogs(ctx, []models.LogsMessage{m}); err != nil {
				return err
			}
		}
	case "traces":
		for start := 0; start < len(e.Traces.Spans); start += size {
			m := *e.Traces
			m.ID = fmt.Sprintf("%s/%d", e.ID, start)
			m.Spans = m.Spans[start:min(start+size, len(m.Spans))]
			if err = s.flushTraces(ctx, []models.TracesMessage{m}); err != nil {
				return err
			}
		}
	case "metrics":
		for start := 0; start < len(e.Metrics.Points); start += size {
			m := *e.Metrics
			m.ID = fmt.Sprintf("%s/%d", e.ID, start)
			m.Points = m.Points[start:min(start+size, len(m.Points))]
			if err = s.flushMetrics(ctx, []models.MetricsMessage{m}); err != nil {
				return err
			}
		}
	case "heartbeats":
		m := *e.Heartbeat
		m.ID = e.ID
		if err = s.flushHeartbeatCheckIns(ctx, []models.HeartbeatCheckIn{m}); err != nil {
			return err
		}
	}
	state := "unmetered"
	if e.Signal != "heartbeats" {
		state, err = billingservice.RecordSignalUsage(ctx, tx, billingservice.RecordSignalUsageInput{OrganizationID: e.OrganizationID, Signal: e.Signal, Bytes: e.AcceptedBytes, PeriodStart: e.PeriodStart}, s.logger)
		if err != nil {
			return err
		}

		// Keep first-received bookkeeping out of admission.
		_, err = tx.Exec(ctx, `UPDATE app SET `+e.Signal+`_first_received_at=COALESCE(`+e.Signal+`_first_received_at,$2) WHERE id=$1`, e.AppID, e.ReceivedAt)
		if err != nil {
			return err
		}
	}
	_, err = tx.Exec(ctx, `UPDATE telemetry_delivery_receipt SET delivered_at=now(),accounting_state=$2 WHERE id=$1`, e.ID, state)
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}

type deliveryTxKey struct{}

func nullableTime(t time.Time) any {
	if t.IsZero() {
		return nil
	}
	return t
}
