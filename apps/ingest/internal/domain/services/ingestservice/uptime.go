package ingestservice

import (
	"context"
	"fmt"
	"log/slog"
	"regexp"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/errs"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/models"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/services/billingservice"
	"github.com/orvo-sh/orvo/apps/ingest/internal/telemetry"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/apperr"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/pgutil"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/util"
)

// UptimeTarget is what a prober needs to run one monitor: no names, owners or thresholds.
type UptimeTarget struct {
	ID              string              `json:"id"`
	Revision        int32               `json:"revision"`
	IntervalSeconds int32               `json:"intervalSeconds"`
	TimeoutMs       int32               `json:"timeoutMs"`
	Request         UptimeTargetRequest `json:"request"`
	Expect          UptimeTargetExpect  `json:"expect"`
}

type UptimeTargetRequest struct {
	Method          string `json:"method"`
	URL             string `json:"url"`
	FollowRedirects bool   `json:"followRedirects"`
}

type UptimeTargetExpect struct {
	Status  []string       `json:"status"`
	Keyword *UptimeKeyword `json:"keyword"`
}

type UptimeKeyword struct {
	Text string `json:"text"`
	Mode string `json:"mode"`
}

// UptimeResultsInput is one prober batch, as posted to /v1/uptime/results.
type UptimeResultsInput struct {
	Region        string              `json:"region"`
	Colo          string              `json:"colo"`
	ProberVersion string              `json:"proberVersion"`
	Results       []UptimeResultInput `json:"results"`
}

type UptimeResultInput struct {
	MonitorID   string  `json:"monitorId"`
	Revision    int32   `json:"revision"`
	ScheduledAt string  `json:"scheduledAt"`
	StartedAt   string  `json:"startedAt"`
	OK          bool    `json:"ok"`
	StatusCode  *int    `json:"statusCode"`
	DurationMs  int     `json:"durationMs"`
	Error       *string `json:"error"`
	Attempts    int     `json:"attempts"`
	Redirects   int     `json:"redirects"`
	Bytes       int     `json:"bytes"`
}

type UptimeResultsSummary struct {
	Accepted int `json:"accepted"`
	Ignored  int `json:"ignored"`
}

const maxUptimeResults = 1000

var (
	uptimeRegionPattern     = regexp.MustCompile(`^[a-z0-9-]{2,32}$`)
	uptimeErrorCategories   = []string{"timeout", "dns", "tls", "connect", "status", "keyword", "internal"}
	maxUptimeClockSkew      = 5 * time.Minute
	maxUptimeResultAge      = 7 * 24 * time.Hour
	uptimeDurationUpperMs   = 10 * 60 * 1000
	uptimeIdentifierMaxSize = 64
)

// ListUptimeTargets returns every monitor a prober should run now: not paused,
// app not being deleted, and (on Orvo Cloud) an organization with billing access.
func (service *service) ListUptimeTargets(ctx context.Context) ([]UptimeTarget, apperr.Error) {
	rows, err := service.postgres.Pool().Query(ctx, `
		SELECT
			uptime_monitor.id,
			uptime_monitor.revision,
			uptime_monitor.interval_seconds,
			uptime_monitor.timeout_ms,
			uptime_monitor.method::text,
			uptime_monitor.url,
			uptime_monitor.follow_redirects,
			uptime_monitor.expected_status,
			uptime_monitor.keyword,
			uptime_monitor.keyword_mode::text,
			app.organization_id
		FROM uptime_monitor
		INNER JOIN app ON app.id = uptime_monitor.app_id
		WHERE uptime_monitor.paused_at IS NULL AND app.deletion_requested_at IS NULL
		ORDER BY uptime_monitor.id
	`)
	if err != nil {
		service.logger.ErrorContext(ctx, "ListUptimeTargets: failed to load monitors", slog.Any("error", err))
		return nil, errs.ErrDependencyUnavailable
	}
	defer rows.Close()

	type monitorRow struct {
		target         UptimeTarget
		organizationID string
	}
	monitors := make([]monitorRow, 0)
	for rows.Next() {
		var row monitorRow
		var keyword *string
		var keywordMode string
		if err := rows.Scan(
			&row.target.ID,
			&row.target.Revision,
			&row.target.IntervalSeconds,
			&row.target.TimeoutMs,
			&row.target.Request.Method,
			&row.target.Request.URL,
			&row.target.Request.FollowRedirects,
			&row.target.Expect.Status,
			&keyword,
			&keywordMode,
			&row.organizationID,
		); err != nil {
			service.logger.ErrorContext(ctx, "ListUptimeTargets: failed to read monitor", slog.Any("error", err))
			return nil, errs.ErrDependencyUnavailable
		}
		if keyword != nil && *keyword != "" {
			row.target.Expect.Keyword = &UptimeKeyword{Text: *keyword, Mode: keywordMode}
		}
		monitors = append(monitors, row)
	}
	if err := rows.Err(); err != nil {
		service.logger.ErrorContext(ctx, "ListUptimeTargets: failed to read monitors", slog.Any("error", err))
		return nil, errs.ErrDependencyUnavailable
	}

	access := make(map[string]bool)
	targets := make([]UptimeTarget, 0, len(monitors))
	for _, monitor := range monitors {
		if !service.config.SelfHosted {
			allowed, known := access[monitor.organizationID]
			if !known {
				state, err := service.postgres.Queries().GetBillingState(ctx, monitor.organizationID)
				switch {
				case pgutil.IsNoRows(err):
					allowed = false
				case err != nil:
					service.logger.ErrorContext(ctx, "ListUptimeTargets: failed to load billing state", slog.Any("error", err))
					return nil, errs.ErrDependencyUnavailable
				default:
					allowed = billingservice.HasBillingAccess(state)
				}
				access[monitor.organizationID] = allowed
			}
			if !allowed {
				continue
			}
		}
		targets = append(targets, monitor.target)
	}
	return targets, nil
}

type validUptimeResult struct {
	input       UptimeResultInput
	scheduledAt time.Time
	startedAt   time.Time
}

// validateUptimeResults checks a batch's shape. It rejects the whole batch on a
// malformed field: a prober sending bad data needs fixing, not partial storage.
func validateUptimeResults(input UptimeResultsInput, now time.Time) ([]validUptimeResult, error) {
	if !uptimeRegionPattern.MatchString(input.Region) {
		return nil, fmt.Errorf("invalid region")
	}
	if input.Colo == "" || len(input.Colo) > uptimeIdentifierMaxSize {
		return nil, fmt.Errorf("invalid colo")
	}
	if input.ProberVersion == "" || len(input.ProberVersion) > uptimeIdentifierMaxSize {
		return nil, fmt.Errorf("invalid prober version")
	}
	if len(input.Results) > maxUptimeResults {
		return nil, fmt.Errorf("too many results")
	}
	results := make([]validUptimeResult, 0, len(input.Results))
	for _, result := range input.Results {
		if result.MonitorID == "" || len(result.MonitorID) > uptimeIdentifierMaxSize || result.Revision < 0 {
			return nil, fmt.Errorf("invalid monitor")
		}
		scheduledAt, err := time.Parse(time.RFC3339Nano, result.ScheduledAt)
		if err != nil {
			return nil, fmt.Errorf("invalid scheduledAt")
		}
		startedAt, err := time.Parse(time.RFC3339Nano, result.StartedAt)
		if err != nil || startedAt.After(now.Add(maxUptimeClockSkew)) || startedAt.Before(now.Add(-maxUptimeResultAge)) {
			return nil, fmt.Errorf("invalid startedAt")
		}
		if result.StatusCode != nil && (*result.StatusCode < 100 || *result.StatusCode > 599) {
			return nil, fmt.Errorf("invalid statusCode")
		}
		if result.DurationMs < 0 || result.DurationMs > uptimeDurationUpperMs {
			return nil, fmt.Errorf("invalid durationMs")
		}
		if result.Error != nil && !slices.Contains(uptimeErrorCategories, *result.Error) {
			return nil, fmt.Errorf("invalid error category")
		}
		if result.OK != (result.Error == nil) {
			return nil, fmt.Errorf("ok and error disagree")
		}
		if result.Attempts < 1 || result.Attempts > 2 || result.Redirects < 0 || result.Redirects > 20 || result.Bytes < 0 {
			return nil, fmt.Errorf("invalid counters")
		}
		results = append(results, validUptimeResult{input: result, scheduledAt: scheduledAt.UTC(), startedAt: startedAt.UTC()})
	}
	slices.SortStableFunc(results, func(a, b validUptimeResult) int { return a.startedAt.Compare(b.startedAt) })
	return results, nil
}

// IngestUptimeResults updates each region's latest result and streaks in
// PostgreSQL (the app's uptime worker decides status from those), then queues
// the checks for ClickHouse. Results for unknown, paused or outdated monitors,
// and results older than the region's latest, are ignored, so a resent batch is
// harmless.
func (service *service) IngestUptimeResults(ctx context.Context, input UptimeResultsInput) (UptimeResultsSummary, apperr.Error) {
	now := time.Now().UTC()
	results, err := validateUptimeResults(input, now)
	if err != nil {
		return UptimeResultsSummary{}, errs.ErrMalformedPayload
	}
	if len(results) == 0 {
		return UptimeResultsSummary{}, nil
	}

	monitorIDs := make([]string, 0, len(results))
	for _, result := range results {
		monitorIDs = append(monitorIDs, result.input.MonitorID)
	}
	slices.Sort(monitorIDs)
	monitorIDs = slices.Compact(monitorIDs)

	tx, err := service.postgres.Pool().BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		service.logger.ErrorContext(ctx, "IngestUptimeResults: failed to begin transaction", slog.Any("error", err))
		return UptimeResultsSummary{}, errs.ErrDependencyUnavailable
	}
	defer func() { _ = tx.Rollback(ctx) }()

	type monitorInfo struct {
		appID    string
		revision int32
	}
	monitors := make(map[string]monitorInfo, len(monitorIDs))
	rows, err := tx.Query(ctx, `
		SELECT uptime_monitor.id, uptime_monitor.app_id, uptime_monitor.revision
		FROM uptime_monitor
		INNER JOIN app ON app.id = uptime_monitor.app_id
		WHERE uptime_monitor.id = ANY($1::text[])
			AND uptime_monitor.paused_at IS NULL
			AND app.deletion_requested_at IS NULL
	`, monitorIDs)
	if err != nil {
		service.logger.ErrorContext(ctx, "IngestUptimeResults: failed to load monitors", slog.Any("error", err))
		return UptimeResultsSummary{}, errs.ErrDependencyUnavailable
	}
	for rows.Next() {
		var id string
		var info monitorInfo
		if err := rows.Scan(&id, &info.appID, &info.revision); err != nil {
			rows.Close()
			service.logger.ErrorContext(ctx, "IngestUptimeResults: failed to read monitor", slog.Any("error", err))
			return UptimeResultsSummary{}, errs.ErrDependencyUnavailable
		}
		monitors[id] = info
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		service.logger.ErrorContext(ctx, "IngestUptimeResults: failed to read monitors", slog.Any("error", err))
		return UptimeResultsSummary{}, errs.ErrDependencyUnavailable
	}

	summary := UptimeResultsSummary{}
	byApp := make(map[string][]models.UptimeCheck)
	latest := make(map[string]time.Time)
	for _, result := range results {
		info, ok := monitors[result.input.MonitorID]
		if !ok || result.input.Revision != info.revision {
			summary.Ignored++
			continue
		}

		var statusCode *int32
		var chStatusCode *uint16
		if result.input.StatusCode != nil {
			code := int32(*result.input.StatusCode)
			statusCode = &code
			short := uint16(*result.input.StatusCode)
			chStatusCode = &short
		}
		errorCategory := ""
		if result.input.Error != nil {
			errorCategory = *result.input.Error
		}

		// Streaks restart when the monitor's settings changed, and a result older
		// than the region's latest (a resent batch) changes nothing.
		if _, err := tx.Exec(ctx, `
			INSERT INTO uptime_monitor_region AS region_state (
				monitor_id, region, revision, consecutive_failures, consecutive_successes,
				last_checked_at, last_ok, last_status_code, last_duration_ms, last_error, colo, prober_version
			)
			VALUES (
				$1, $2, $3,
				CASE WHEN $4::boolean THEN 0 ELSE 1 END,
				CASE WHEN $4::boolean THEN 1 ELSE 0 END,
				$5, $4::boolean, $6, $7, $8, $9, $10
			)
			ON CONFLICT (monitor_id, region) DO UPDATE SET
				consecutive_failures = CASE
					WHEN EXCLUDED.last_ok THEN 0
					WHEN region_state.revision <> EXCLUDED.revision THEN 1
					ELSE region_state.consecutive_failures + 1
				END,
				consecutive_successes = CASE
					WHEN NOT EXCLUDED.last_ok THEN 0
					WHEN region_state.revision <> EXCLUDED.revision THEN 1
					ELSE region_state.consecutive_successes + 1
				END,
				revision = EXCLUDED.revision,
				last_checked_at = EXCLUDED.last_checked_at,
				last_ok = EXCLUDED.last_ok,
				last_status_code = EXCLUDED.last_status_code,
				last_duration_ms = EXCLUDED.last_duration_ms,
				last_error = EXCLUDED.last_error,
				colo = EXCLUDED.colo,
				prober_version = EXCLUDED.prober_version
			WHERE region_state.last_checked_at < EXCLUDED.last_checked_at
		`,
			result.input.MonitorID,
			input.Region,
			result.input.Revision,
			result.input.OK,
			pgutil.Timestamp(result.startedAt),
			statusCode,
			int32(result.input.DurationMs),
			pgutil.TextFromPtr(result.input.Error),
			input.Colo,
			input.ProberVersion,
		); err != nil {
			service.logger.ErrorContext(ctx, "IngestUptimeResults: failed to update region state", slog.Any("error", err))
			return UptimeResultsSummary{}, errs.ErrDependencyUnavailable
		}

		if result.startedAt.After(latest[result.input.MonitorID]) {
			latest[result.input.MonitorID] = result.startedAt
		}
		byApp[info.appID] = append(byApp[info.appID], models.UptimeCheck{
			MonitorID:     result.input.MonitorID,
			Revision:      uint32(result.input.Revision),
			Region:        input.Region,
			Colo:          input.Colo,
			ProberVersion: input.ProberVersion,
			ScheduledAt:   result.scheduledAt,
			CheckedAt:     result.startedAt,
			OK:            result.input.OK,
			StatusCode:    chStatusCode,
			DurationMs:    uint32(result.input.DurationMs),
			Error:         errorCategory,
			Attempts:      uint8(result.input.Attempts),
			Redirects:     uint8(result.input.Redirects),
			Bytes:         uint32(min(result.input.Bytes, int(^uint32(0)))),
		})
		summary.Accepted++
	}

	for monitorID, checkedAt := range latest {
		if _, err := tx.Exec(ctx, `
			UPDATE uptime_monitor
			SET last_checked_at = GREATEST(COALESCE(last_checked_at, $2), $2)
			WHERE id = $1
		`, monitorID, pgutil.Timestamp(checkedAt)); err != nil {
			service.logger.ErrorContext(ctx, "IngestUptimeResults: failed to update monitor", slog.Any("error", err))
			return UptimeResultsSummary{}, errs.ErrDependencyUnavailable
		}
	}

	if err := tx.Commit(ctx); err != nil {
		service.logger.ErrorContext(ctx, "IngestUptimeResults: failed to commit results", slog.Any("error", err))
		return UptimeResultsSummary{}, errs.ErrDependencyUnavailable
	}

	// History goes through the telemetry queue like heartbeat check-ins. If it is
	// unavailable the prober resends; the state above ignores the repeat.
	appIDs := make([]string, 0, len(byApp))
	for appID := range byApp {
		appIDs = append(appIDs, appID)
	}
	slices.Sort(appIDs)
	for _, appID := range appIDs {
		message := models.UptimeChecksMessage{AppID: appID, Checks: byApp[appID]}
		if appErr := service.publish(ctx, telemetry.Envelope{
			Version:    telemetry.Version,
			ID:         util.GenerateID("upck"),
			AppID:      appID,
			Signal:     "uptime",
			ReceivedAt: now,
			Uptime:     &message,
		}); appErr != nil {
			return UptimeResultsSummary{}, appErr
		}
	}

	return summary, nil
}
