package billingservice

import (
	"context"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	pgdb "github.com/orvo-sh/orvo/apps/ingest/internal/infra/postgres/db"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/pgutil"
)

type RecordSignalUsageInput struct {
	OrganizationID, Signal string
	Bytes                  int64
	PeriodStart            time.Time
}

// Caller owns the receipt transaction: only previously undelivered receipts
// reach this function. Atomic increments need no read-modify-write reservation.
func RecordSignalUsage(ctx context.Context, tx pgx.Tx, in RecordSignalUsageInput, logger *slog.Logger) (string, error) {
	column := map[string]string{"logs": "logs_ingested_bytes", "traces": "traces_ingested_bytes", "metrics": "metrics_ingested_bytes"}[in.Signal]
	if column == "" {
		return "unmetered", nil
	}
	tag, err := tx.Exec(ctx, `UPDATE organization_usage SET `+column+`=`+column+`+$2,updated_at=now() WHERE organization_id=$1 AND current_period_start=$3`, in.OrganizationID, in.Bytes, in.PeriodStart)
	if err != nil {
		return "", err
	}
	if tag.RowsAffected() == 0 {
		return "closed_period", nil
	}
	queries := pgdb.New(tx)
	usage, err := queries.GetOrganizationUsageForUpdate(ctx, in.OrganizationID)
	if err != nil {
		return "", err
	}
	total := usage.LogsIngestedBytes + usage.TracesIngestedBytes + usage.MetricsIngestedBytes
	threshold := 0
	if total >= usage.IngestLimitBytes && !usage.Notified100At.Valid {
		threshold = 100
	} else if float64(total) >= float64(usage.IngestLimitBytes)*0.85 && !usage.Notified85At.Valid {
		threshold = 85
	} else if float64(total) >= float64(usage.IngestLimitBytes)*0.70 && !usage.Notified70At.Valid {
		threshold = 70
	}
	if threshold != 0 {
		svc := service{logger: logger}
		if appErr := svc.triggerUsageThresholdNotification(ctx, triggerUsageThresholdNotificationInput{OrganizationID: in.OrganizationID, Threshold: threshold}, queries); appErr == nil {
			column := map[int]string{70: "notified_70_at", 85: "notified_85_at", 100: "notified_100_at"}[threshold]
			if _, err = tx.Exec(ctx, `UPDATE organization_usage SET `+column+`=$2 WHERE id=$1`, usage.ID, pgutil.Timestamp(time.Now().UTC())); err != nil {
				return "", err
			}
		}
	}
	return "current_period", nil
}
