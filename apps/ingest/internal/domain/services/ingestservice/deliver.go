package ingestservice

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"sort"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/models"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/services/billingservice"
	"github.com/orvo-sh/orvo/apps/ingest/internal/infra/clickhouse"
	"github.com/orvo-sh/orvo/apps/ingest/internal/infra/postgres"
	"github.com/orvo-sh/orvo/apps/ingest/internal/telemetry"
)

type DeliveryService interface {
	Deliver(context.Context, telemetry.Envelope) error
}

func NewWriter(pg *postgres.Client, ch *clickhouse.Client, logger *slog.Logger) DeliveryService {
	return NewWriterWithConfig(pg, ch, logger, Config{})
}

func NewWriterWithConfig(pg *postgres.Client, ch *clickhouse.Client, logger *slog.Logger, config Config) DeliveryService {
	return &service{postgres: pg, clickhouse: ch, logger: logger, config: config}
}

const (
	// Preserve the exact 1,000-record chunk ID boundary ("<receiptID>/0",
	// "<receiptID>/1000", ...) so deterministic RecordIDs remain byte-for-byte
	// identical across rolling upgrades and retry deduplication.
	recordIDChunkSize = 1000
	// Bound the rows built and checked for existence together. Each receipt
	// chunk is still its own ClickHouse insert with its own dedup token.
	maxClickHouseBatchRows = 10000
)

// Deliver serializes the same receipt across all writer replicas. App locks
// match deletion's lock order and remain held until the insert and accounting
// finish. Unrelated receipts don't hold the organization's usage lock during CH IO.
func (s *service) Deliver(ctx context.Context, e telemetry.Envelope) error {
	perErr, err := s.DeliverBatch(ctx, []telemetry.Envelope{e})
	if err != nil {
		return err
	}
	if len(perErr) > 0 {
		return perErr[0]
	}
	return nil
}

type lockedApp struct {
	organizationID      string
	logsFirstReceived   bool
	tracesFirstReceived bool
	metricsFirstRecvd   bool
}

type usageGroupKey struct {
	organizationID string
	periodStart    time.Time
}

type usageGroup struct {
	key          usageGroupKey
	logsBytes    int64
	tracesBytes  int64
	metricsBytes int64
	envelopeIdx  []int
	deltas       []int64
}

type firstSeenKey struct {
	appID  string
	signal string
}

// DeliverBatch durably delivers a bounded batch of envelopes in one PostgreSQL
// transaction. ClickHouse receives one insert per receipt chunk, exactly as a
// single delivery would, so retries that regroup receipts keep the same insert
// dedup tokens. Per-envelope validation,
// ownership, and receipt-identity errors are returned in perErr without failing
// unrelated valid envelopes in the same batch; infrastructure errors return a
// non-nil batch error after rolling back the transaction.
func (s *service) DeliverBatch(ctx context.Context, envelopes []telemetry.Envelope) ([]error, error) {
	if len(envelopes) == 0 {
		return nil, nil
	}
	perErr := make([]error, len(envelopes))

	// Validate envelopes and isolate any duplicate receipt IDs in the same slice
	// so each batch transaction handles distinct receipt rows.
	validIndices := make([]int, 0, len(envelopes))
	var duplicateIndices []int
	seenReceiptIDs := make(map[string]struct{}, len(envelopes))
	appSet := make(map[string]struct{}, len(envelopes))
	for i, e := range envelopes {
		if err := e.Validate(); err != nil {
			perErr[i] = err
			continue
		}
		if _, dup := seenReceiptIDs[e.ID]; dup {
			duplicateIndices = append(duplicateIndices, i)
			continue
		}
		seenReceiptIDs[e.ID] = struct{}{}
		validIndices = append(validIndices, i)
		appSet[e.AppID] = struct{}{}
	}
	if len(validIndices) == 0 {
		return perErr, nil
	}

	tx, err := s.postgres.Pool().Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(context.Background())

	// Lock all referenced apps in ascending id order (matching deleteOrganization
	// and deleteApp). FOR KEY SHARE blocks app/organization deletion (FOR UPDATE /
	// DELETE) and updates to unique-indexed columns (id, organization_id, name),
	// while avoiding
	// lock-upgrade deadlocks against concurrent non-key *_first_received_at updates.
	sortedAppIDs := make([]string, 0, len(appSet))
	for id := range appSet {
		sortedAppIDs = append(sortedAppIDs, id)
	}
	slices.Sort(sortedAppIDs)

	appRows, err := tx.Query(ctx, `
		SELECT id, organization_id,
		       logs_first_received_at IS NOT NULL,
		       traces_first_received_at IS NOT NULL,
		       metrics_first_received_at IS NOT NULL
		FROM app
		WHERE id = ANY($1::text[]) AND deletion_requested_at IS NULL
		ORDER BY id
		FOR KEY SHARE
	`, sortedAppIDs)
	if err != nil {
		return nil, err
	}
	apps := make(map[string]lockedApp, len(sortedAppIDs))
	for appRows.Next() {
		var id string
		var info lockedApp
		if err := appRows.Scan(&id, &info.organizationID, &info.logsFirstReceived, &info.tracesFirstReceived, &info.metricsFirstRecvd); err != nil {
			appRows.Close()
			return nil, err
		}
		apps[id] = info
	}
	if err := appRows.Err(); err != nil {
		appRows.Close()
		return nil, err
	}
	appRows.Close()

	// Filter live, authorized envelopes; deleted apps are deliberately discarded (nil error).
	authorized := make([]int, 0, len(validIndices))
	for _, idx := range validIndices {
		e := envelopes[idx]
		info, exists := apps[e.AppID]
		if !exists {
			continue // Deliberately discard deleted apps.
		}
		if !telemetry.Unmetered(e.Signal) && info.organizationID != e.OrganizationID {
			perErr[idx] = errors.New("envelope organization does not own application")
			continue
		}
		authorized = append(authorized, idx)
	}

	if len(authorized) == 0 {
		if err := tx.Commit(ctx); err != nil {
			return nil, err
		}
		return s.deliverRemainingDuplicates(ctx, envelopes, duplicateIndices, perErr)
	}

	// Sort authorized indices by receipt ID for deterministic receipt row lock order.
	sort.Slice(authorized, func(a, b int) bool {
		return envelopes[authorized[a]].ID < envelopes[authorized[b]].ID
	})

	// Insert all receipts in one round-trip; fresh inserts already hold an
	// uncommitted row/index lock and need no follow-up SELECT ... FOR UPDATE.
	rcptIDs := make([]string, len(authorized))
	rcptAppIDs := make([]string, len(authorized))
	rcptOrgIDs := make([]string, len(authorized))
	rcptSignals := make([]string, len(authorized))
	rcptBytes := make([]int64, len(authorized))
	rcptPeriods := make([]pgtype.Timestamp, len(authorized))
	rcptReceived := make([]pgtype.Timestamp, len(authorized))
	for i, idx := range authorized {
		e := envelopes[idx]
		rcptIDs[i] = e.ID
		rcptAppIDs[i] = e.AppID
		rcptOrgIDs[i] = e.OrganizationID
		rcptSignals[i] = e.Signal
		rcptBytes[i] = e.AcceptedBytes
		rcptPeriods[i] = nullableTimestamp(e.PeriodStart)
		rcptReceived[i] = pgtype.Timestamp{Time: e.ReceivedAt.UTC(), Valid: true}
	}

	inserted := make(map[string]struct{}, len(authorized))
	insRows, err := tx.Query(ctx, `
		INSERT INTO telemetry_delivery_receipt (id, app_id, organization_id, signal, accepted_bytes, period_start, received_at)
		SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::bigint[], $6::timestamp[], $7::timestamp[])
		ON CONFLICT (id) DO NOTHING
		RETURNING id
	`, rcptIDs, rcptAppIDs, rcptOrgIDs, rcptSignals, rcptBytes, rcptPeriods, rcptReceived)
	if err != nil {
		return nil, err
	}
	for insRows.Next() {
		var id string
		if err := insRows.Scan(&id); err != nil {
			insRows.Close()
			return nil, err
		}
		inserted[id] = struct{}{}
	}
	if err := insRows.Err(); err != nil {
		insRows.Close()
		return nil, err
	}
	insRows.Close()

	// Lock and verify any pre-existing receipts (redeliveries / idempotency retries).
	var conflictIDs []string
	for _, idx := range authorized {
		if _, ok := inserted[envelopes[idx].ID]; !ok {
			conflictIDs = append(conflictIDs, envelopes[idx].ID)
		}
	}

	type existingReceipt struct {
		appID     string
		signal    string
		bytes     int64
		delivered *time.Time
	}
	existing := make(map[string]existingReceipt, len(conflictIDs))
	if len(conflictIDs) > 0 {
		exRows, err := tx.Query(ctx, `
			SELECT id, app_id, signal, accepted_bytes, delivered_at
			FROM telemetry_delivery_receipt
			WHERE id = ANY($1::text[])
			ORDER BY id
			FOR UPDATE
		`, conflictIDs)
		if err != nil {
			return nil, err
		}
		for exRows.Next() {
			var id string
			var r existingReceipt
			if err := exRows.Scan(&id, &r.appID, &r.signal, &r.bytes, &r.delivered); err != nil {
				exRows.Close()
				return nil, err
			}
			existing[id] = r
		}
		if err := exRows.Err(); err != nil {
			exRows.Close()
			return nil, err
		}
		exRows.Close()
	}

	pending := make([]int, 0, len(authorized))
	for _, idx := range authorized {
		e := envelopes[idx]
		if _, fresh := inserted[e.ID]; fresh {
			pending = append(pending, idx)
			continue
		}
		r, ok := existing[e.ID]
		if !ok {
			return nil, fmt.Errorf("receipt %s missing after conflict", e.ID)
		}
		if r.appID != e.AppID || r.signal != e.Signal || r.bytes != e.AcceptedBytes {
			perErr[idx] = errors.New("receipt identity conflicts with existing delivery")
			continue
		}
		if r.delivered != nil {
			continue // Already durably delivered; skip CH and usage.
		}
		pending = append(pending, idx)
	}

	if len(pending) == 0 {
		if err := tx.Commit(ctx); err != nil {
			return nil, err
		}
		return s.deliverRemainingDuplicates(ctx, envelopes, duplicateIndices, perErr)
	}

	// Preserve app-deletion fencing through all ClickHouse writes without taking
	// a second PostgreSQL pool slot.
	deliveryCtx := context.WithValue(ctx, deliveryTxKey{}, tx)
	if err := s.flushPendingEnvelopes(deliveryCtx, envelopes, pending); err != nil {
		return nil, err
	}

	// Aggregate metered usage updates by (organization_id, period_start) and
	// apply them in deterministic order to avoid cross-org lock contention.
	states := make(map[int]string, len(pending))
	usageGroups := make(map[usageGroupKey]*usageGroup)
	firstSeen := make(map[firstSeenKey]time.Time)

	for _, idx := range pending {
		e := envelopes[idx]
		if telemetry.Unmetered(e.Signal) {
			states[idx] = "unmetered"
			continue
		}
		key := usageGroupKey{organizationID: e.OrganizationID, periodStart: e.PeriodStart.UTC()}
		grp, ok := usageGroups[key]
		if !ok {
			grp = &usageGroup{key: key}
			usageGroups[key] = grp
		}
		switch e.Signal {
		case "logs":
			grp.logsBytes += e.AcceptedBytes
		case "traces":
			grp.tracesBytes += e.AcceptedBytes
		case "metrics":
			grp.metricsBytes += e.AcceptedBytes
		}
		grp.envelopeIdx = append(grp.envelopeIdx, idx)
		grp.deltas = append(grp.deltas, e.AcceptedBytes)

		info := apps[e.AppID]
		needsFirstSeen := (e.Signal == "logs" && !info.logsFirstReceived) ||
			(e.Signal == "traces" && !info.tracesFirstReceived) ||
			(e.Signal == "metrics" && !info.metricsFirstRecvd)
		if needsFirstSeen {
			fsk := firstSeenKey{appID: e.AppID, signal: e.Signal}
			if prev, exists := firstSeen[fsk]; !exists || e.ReceivedAt.Before(prev) {
				firstSeen[fsk] = e.ReceivedAt
			}
		}
	}

	sortedGroups := make([]*usageGroup, 0, len(usageGroups))
	for _, grp := range usageGroups {
		sortedGroups = append(sortedGroups, grp)
	}
	sort.Slice(sortedGroups, func(a, b int) bool {
		if sortedGroups[a].key.organizationID != sortedGroups[b].key.organizationID {
			return sortedGroups[a].key.organizationID < sortedGroups[b].key.organizationID
		}
		return sortedGroups[a].key.periodStart.Before(sortedGroups[b].key.periodStart)
	})

	for _, grp := range sortedGroups {
		state := "unmetered"
		if !s.config.SelfHosted {
			var err error
			state, err = billingservice.RecordPeriodUsage(ctx, tx, billingservice.RecordPeriodUsageInput{
				OrganizationID: grp.key.organizationID,
				PeriodStart:    grp.key.periodStart,
				LogsBytes:      grp.logsBytes,
				TracesBytes:    grp.tracesBytes,
				MetricsBytes:   grp.metricsBytes,
				EnvelopeBytes:  grp.deltas,
			}, s.logger)
			if err != nil {
				return nil, err
			}
		}
		for _, idx := range grp.envelopeIdx {
			states[idx] = state
		}
	}

	// Only update *_first_received_at when NULL on the locked app row.
	if len(firstSeen) > 0 {
		keys := make([]firstSeenKey, 0, len(firstSeen))
		for k := range firstSeen {
			keys = append(keys, k)
		}
		sort.Slice(keys, func(a, b int) bool {
			if keys[a].appID != keys[b].appID {
				return keys[a].appID < keys[b].appID
			}
			return keys[a].signal < keys[b].signal
		})
		for _, k := range keys {
			col := k.signal + "_first_received_at"
			if _, err := tx.Exec(ctx, `UPDATE app SET `+col+`=$2 WHERE id=$1 AND `+col+` IS NULL`, k.appID, firstSeen[k]); err != nil {
				return nil, err
			}
		}
	}

	// Mark all pending receipts delivered in one round-trip.
	doneIDs := make([]string, len(pending))
	doneStates := make([]string, len(pending))
	for i, idx := range pending {
		doneIDs[i] = envelopes[idx].ID
		doneStates[i] = states[idx]
	}
	if _, err := tx.Exec(ctx, `
		UPDATE telemetry_delivery_receipt AS r
		SET delivered_at = now(), accounting_state = d.state
		FROM unnest($1::text[], $2::text[]) AS d(id, state)
		WHERE r.id = d.id
	`, doneIDs, doneStates); err != nil {
		return nil, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return s.deliverRemainingDuplicates(ctx, envelopes, duplicateIndices, perErr)
}

func (s *service) deliverRemainingDuplicates(ctx context.Context, envelopes []telemetry.Envelope, duplicateIndices []int, perErr []error) ([]error, error) {
	for _, idx := range duplicateIndices {
		perErr[idx] = s.Deliver(ctx, envelopes[idx])
	}
	return perErr, nil
}

func (s *service) flushPendingEnvelopes(ctx context.Context, envelopes []telemetry.Envelope, pending []int) error {
	var (
		logMsgs       []models.LogsMessage
		logRows       int
		traceMsgs     []models.TracesMessage
		traceRows     int
		metricMsgs    []models.MetricsMessage
		metricRows    int
		heartbeatMsgs []models.HeartbeatCheckIn
		uptimeMsgs    []models.UptimeChecksMessage
		uptimeRows    int
	)

	flushLogBatch := func() error {
		if len(logMsgs) == 0 {
			return nil
		}
		err := s.flushLogs(ctx, logMsgs)
		logMsgs = logMsgs[:0]
		logRows = 0
		return err
	}
	flushTraceBatch := func() error {
		if len(traceMsgs) == 0 {
			return nil
		}
		err := s.flushTraces(ctx, traceMsgs)
		traceMsgs = traceMsgs[:0]
		traceRows = 0
		return err
	}
	flushMetricBatch := func() error {
		if len(metricMsgs) == 0 {
			return nil
		}
		err := s.flushMetrics(ctx, metricMsgs)
		metricMsgs = metricMsgs[:0]
		metricRows = 0
		return err
	}
	flushHeartbeatBatch := func() error {
		if len(heartbeatMsgs) == 0 {
			return nil
		}
		err := s.flushHeartbeatCheckIns(ctx, heartbeatMsgs)
		heartbeatMsgs = heartbeatMsgs[:0]
		return err
	}

	flushUptimeBatch := func() error {
		if len(uptimeMsgs) == 0 {
			return nil
		}
		err := s.flushUptimeChecks(ctx, uptimeMsgs)
		uptimeMsgs = uptimeMsgs[:0]
		uptimeRows = 0
		return err
	}

	for _, idx := range pending {
		e := envelopes[idx]
		switch e.Signal {
		case "logs":
			for start := 0; start < len(e.Logs.Records); start += recordIDChunkSize {
				chunk := e.Logs.Records[start:min(start+recordIDChunkSize, len(e.Logs.Records))]
				if logRows > 0 && logRows+len(chunk) > maxClickHouseBatchRows {
					if err := flushLogBatch(); err != nil {
						return err
					}
				}
				m := *e.Logs
				m.ID = fmt.Sprintf("%s/%d", e.ID, start)
				m.Records = chunk
				logMsgs = append(logMsgs, m)
				logRows += len(chunk)
			}
		case "traces":
			for start := 0; start < len(e.Traces.Spans); start += recordIDChunkSize {
				chunk := e.Traces.Spans[start:min(start+recordIDChunkSize, len(e.Traces.Spans))]
				if traceRows > 0 && traceRows+len(chunk) > maxClickHouseBatchRows {
					if err := flushTraceBatch(); err != nil {
						return err
					}
				}
				m := *e.Traces
				m.ID = fmt.Sprintf("%s/%d", e.ID, start)
				m.Spans = chunk
				traceMsgs = append(traceMsgs, m)
				traceRows += len(chunk)
			}
		case "metrics":
			for start := 0; start < len(e.Metrics.Points); start += recordIDChunkSize {
				chunk := e.Metrics.Points[start:min(start+recordIDChunkSize, len(e.Metrics.Points))]
				if metricRows > 0 && metricRows+len(chunk) > maxClickHouseBatchRows {
					if err := flushMetricBatch(); err != nil {
						return err
					}
				}
				m := *e.Metrics
				m.ID = fmt.Sprintf("%s/%d", e.ID, start)
				m.Points = chunk
				metricMsgs = append(metricMsgs, m)
				metricRows += len(chunk)
			}
		case "heartbeats":
			if len(heartbeatMsgs) >= maxClickHouseBatchRows {
				if err := flushHeartbeatBatch(); err != nil {
					return err
				}
			}
			m := *e.Heartbeat
			m.ID = e.ID
			heartbeatMsgs = append(heartbeatMsgs, m)
		case "uptime":
			if uptimeRows > 0 && uptimeRows+len(e.Uptime.Checks) > maxClickHouseBatchRows {
				if err := flushUptimeBatch(); err != nil {
					return err
				}
			}
			m := *e.Uptime
			m.ID = e.ID
			uptimeMsgs = append(uptimeMsgs, m)
			uptimeRows += len(m.Checks)
		}
	}

	if err := flushLogBatch(); err != nil {
		return err
	}
	if err := flushTraceBatch(); err != nil {
		return err
	}
	if err := flushMetricBatch(); err != nil {
		return err
	}
	if err := flushHeartbeatBatch(); err != nil {
		return err
	}
	return flushUptimeBatch()
}

type deliveryTxKey struct{}

func nullableTimestamp(t time.Time) pgtype.Timestamp {
	if t.IsZero() {
		return pgtype.Timestamp{Valid: false}
	}
	return pgtype.Timestamp{Time: t.UTC(), Valid: true}
}
