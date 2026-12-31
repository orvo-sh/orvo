package chdb

import (
	"context"
	"fmt"
	"time"
)

const insertUptimeChecks = `
INSERT INTO uptime_checks (
  id,
  app_id,
  monitor_id,
  revision,
  region,
  colo,
  prober_version,
  scheduled_at,
  checked_at,
  ok,
  status_code,
  duration_ms,
  error,
  attempts,
  redirects,
  bytes
)
`

type InsertUptimeChecksParams struct {
	ID            string    `json:"id"`
	AppID         string    `json:"app_id"`
	MonitorID     string    `json:"monitor_id"`
	Revision      uint32    `json:"revision"`
	Region        string    `json:"region"`
	Colo          string    `json:"colo"`
	ProberVersion string    `json:"prober_version"`
	ScheduledAt   time.Time `json:"scheduled_at"`
	CheckedAt     time.Time `json:"checked_at"`
	OK            bool      `json:"ok"`
	StatusCode    *uint16   `json:"status_code"`
	DurationMs    uint32    `json:"duration_ms"`
	Error         string    `json:"error"`
	Attempts      uint8     `json:"attempts"`
	Redirects     uint8     `json:"redirects"`
	Bytes         uint32    `json:"bytes"`
}

func (q *Queries) InsertUptimeChecks(ctx context.Context, arg []InsertUptimeChecksParams) error {
	if len(arg) == 0 {
		return nil
	}

	batch, err := q.db.PrepareBatch(ctx, insertUptimeChecks)
	if err != nil {
		return fmt.Errorf("clickhouse: prepare uptime checks batch: %w", err)
	}

	for _, params := range arg {
		if err := batch.Append(
			params.ID,
			params.AppID,
			params.MonitorID,
			params.Revision,
			params.Region,
			params.Colo,
			params.ProberVersion,
			params.ScheduledAt,
			params.CheckedAt,
			params.OK,
			params.StatusCode,
			params.DurationMs,
			params.Error,
			params.Attempts,
			params.Redirects,
			params.Bytes,
		); err != nil {
			return fmt.Errorf("clickhouse: append uptime check row: %w", err)
		}
	}

	if err := batch.Send(); err != nil {
		return fmt.Errorf("clickhouse: send uptime checks batch: %w", err)
	}

	return nil
}
