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

type RecordPeriodUsageInput struct {
	OrganizationID string
	PeriodStart    time.Time
	LogsBytes      int64
	TracesBytes    int64
	MetricsBytes   int64
}

// RecordPeriodUsage atomically applies aggregated signal byte increments for one
// (organization, period_start) in a single UPDATE ... RETURNING round-trip. The
// caller owns the receipt transaction: only previously undelivered receipts reach
// this function, so increments need no read-modify-write reservation.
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

	threshold := reachedThreshold(logsBytes+tracesBytes+metricsBytes, limitBytes)
	notified := map[int]bool{70: notified70.Valid, 85: notified85.Valid, 100: notified100.Valid}
	if threshold == 0 || notified[threshold] {
		return "current_period", nil
	}

	svc := service{logger: logger}
	if appErr := svc.triggerUsageThresholdNotification(ctx, triggerUsageThresholdNotificationInput{OrganizationID: in.OrganizationID, Threshold: threshold}, pgdb.New(tx)); appErr != nil {
		return "current_period", nil
	}
	// Mark the lower thresholds too, so a jump past them is announced once.
	if _, err := tx.Exec(ctx, `
		UPDATE organization_usage
		SET notified_70_at = COALESCE(notified_70_at, $2),
		    notified_85_at = CASE WHEN $3::int >= 85 THEN COALESCE(notified_85_at, $2) ELSE notified_85_at END,
		    notified_100_at = CASE WHEN $3::int >= 100 THEN COALESCE(notified_100_at, $2) ELSE notified_100_at END
		WHERE id = $1`, usageID, pgutil.Timestamp(time.Now().UTC()), threshold); err != nil {
		return "", err
	}
	return "current_period", nil
}
