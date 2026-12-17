package billingservice

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	pgdb "github.com/orvo-sh/orvo/apps/ingest/internal/infra/postgres/db"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/pgutil"
)

type RecordSignalUsageInput struct {
	OrganizationID, Signal string
	Bytes                  int64
	PeriodStart            time.Time
}

type RecordPeriodUsageInput struct {
	OrganizationID string
	PeriodStart    time.Time
	LogsBytes      int64
	TracesBytes    int64
	MetricsBytes   int64
	// Ordered per-envelope byte increments in this (org, period) batch so
	// threshold notifications fire identically to sequential delivery.
	EnvelopeBytes []int64
}

// Caller owns the receipt transaction: only previously undelivered receipts
// reach this function. Atomic increments need no read-modify-write reservation.
func RecordSignalUsage(ctx context.Context, tx pgx.Tx, in RecordSignalUsageInput, logger *slog.Logger) (string, error) {
	batch := RecordPeriodUsageInput{
		OrganizationID: in.OrganizationID,
		PeriodStart:    in.PeriodStart,
		EnvelopeBytes:  []int64{in.Bytes},
	}
	switch in.Signal {
	case "logs":
		batch.LogsBytes = in.Bytes
	case "traces":
		batch.TracesBytes = in.Bytes
	case "metrics":
		batch.MetricsBytes = in.Bytes
	default:
		return "unmetered", nil
	}
	return RecordPeriodUsage(ctx, tx, batch, logger)
}

// RecordPeriodUsage atomically applies aggregated signal byte increments for one
// (organization, period_start) in a single UPDATE ... RETURNING round-trip.
func RecordPeriodUsage(ctx context.Context, tx pgx.Tx, in RecordPeriodUsageInput, logger *slog.Logger) (string, error) {
	var (
		usageID      string
		logsBytes    int64
		tracesBytes  int64
		metricsBytes int64
		limitBytes   int64
		notified70   pgtype.Timestamp
		notified85   pgtype.Timestamp
		notified100  pgtype.Timestamp
	)
	err := tx.QueryRow(
		ctx,
		`UPDATE organization_usage
		 SET logs_ingested_bytes = logs_ingested_bytes + $2,
		     traces_ingested_bytes = traces_ingested_bytes + $3,
		     metrics_ingested_bytes = metrics_ingested_bytes + $4,
		     updated_at = now()
		 WHERE organization_id = $1 AND current_period_start = $5
		 RETURNING id, logs_ingested_bytes, traces_ingested_bytes, metrics_ingested_bytes,
		           ingest_limit_bytes, notified_70_at, notified_85_at, notified_100_at`,
		in.OrganizationID, in.LogsBytes, in.TracesBytes, in.MetricsBytes, in.PeriodStart,
	).Scan(&usageID, &logsBytes, &tracesBytes, &metricsBytes, &limitBytes, &notified70, &notified85, &notified100)
	if errors.Is(err, pgx.ErrNoRows) {
		return "closed_period", nil
	}
	if err != nil {
		return "", err
	}

	finalTotal := logsBytes + tracesBytes + metricsBytes
	if float64(finalTotal) < float64(limitBytes)*0.70 || (notified70.Valid && notified85.Valid && notified100.Valid) {
		return "current_period", nil
	}

	deltas := in.EnvelopeBytes
	if len(deltas) == 0 {
		deltas = []int64{in.LogsBytes + in.TracesBytes + in.MetricsBytes}
	}
	batchBytes := in.LogsBytes + in.TracesBytes + in.MetricsBytes
	runningTotal := finalTotal - batchBytes

	var queries *pgdb.Queries
	svc := service{logger: logger}
	for _, delta := range deltas {
		runningTotal += delta
		threshold := 0
		if runningTotal >= limitBytes && !notified100.Valid {
			threshold = 100
		} else if float64(runningTotal) >= float64(limitBytes)*0.85 && !notified85.Valid {
			threshold = 85
		} else if float64(runningTotal) >= float64(limitBytes)*0.70 && !notified70.Valid {
			threshold = 70
		}
		if threshold == 0 {
			continue
		}
		if queries == nil {
			queries = pgdb.New(tx)
		}
		if appErr := svc.triggerUsageThresholdNotification(ctx, triggerUsageThresholdNotificationInput{OrganizationID: in.OrganizationID, Threshold: threshold}, queries); appErr == nil {
			now := pgutil.Timestamp(time.Now().UTC())
			var column string
			switch threshold {
			case 70:
				column = "notified_70_at"
				notified70 = now
			case 85:
				column = "notified_85_at"
				notified85 = now
			case 100:
				column = "notified_100_at"
				notified100 = now
			}
			if _, err = tx.Exec(ctx, `UPDATE organization_usage SET `+column+`=$2 WHERE id=$1`, usageID, now); err != nil {
				return "", err
			}
		}
	}
	return "current_period", nil
}
