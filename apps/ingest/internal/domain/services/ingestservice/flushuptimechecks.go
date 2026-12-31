package ingestservice

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/models"
	chdb "github.com/orvo-sh/orvo/apps/ingest/internal/infra/clickhouse/db"
	"github.com/orvo-sh/orvo/apps/ingest/internal/telemetry"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/chutil"
)

// flushUptimeChecks writes each envelope's checks as one insert group, so a
// redelivered envelope reuses the same dedup token and record IDs.
func (service *service) flushUptimeChecks(ctx context.Context, batch []models.UptimeChecksMessage) error {
	groups := make([][]chdb.InsertUptimeChecksParams, 0, len(batch))
	now := time.Now().UTC()
	for _, message := range batch {
		rows := make([]chdb.InsertUptimeChecksParams, 0, len(message.Checks))
		for index, check := range message.Checks {
			rows = append(rows, chdb.InsertUptimeChecksParams{
				ID:            telemetry.RecordID(message.ID, "upck", index),
				AppID:         message.AppID,
				MonitorID:     check.MonitorID,
				Revision:      check.Revision,
				Region:        check.Region,
				Colo:          check.Colo,
				ProberVersion: check.ProberVersion,
				ScheduledAt:   chutil.NormalizeTime(check.ScheduledAt, now),
				CheckedAt:     chutil.NormalizeTime(check.CheckedAt, now),
				OK:            check.OK,
				StatusCode:    check.StatusCode,
				DurationMs:    check.DurationMs,
				Error:         check.Error,
				Attempts:      check.Attempts,
				Redirects:     check.Redirects,
				Bytes:         check.Bytes,
			})
		}
		groups = append(groups, rows)
	}

	if _, ok := ctx.Value(deliveryTxKey{}).(pgx.Tx); ok {
		return service.clickhouse.InsertUptimeChecks(ctx, groups...)
	}
	appIDs := make([]string, 0, len(batch))
	for _, message := range batch {
		appIDs = append(appIDs, message.AppID)
	}
	return service.withWritableApps(ctx, writableAppsInput{
		AppIDs: appIDs,
		Write: func(allowed map[string]bool) error {
			writable := make([][]chdb.InsertUptimeChecksParams, 0, len(groups))
			for _, group := range groups {
				if len(group) > 0 && allowed[group[0].AppID] {
					writable = append(writable, group)
				}
			}
			return service.clickhouse.InsertUptimeChecks(ctx, writable...)
		},
	})
}
