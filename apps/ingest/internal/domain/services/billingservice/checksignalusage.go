package billingservice

import (
	"context"
	"time"

	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/errs"
	pgdb "github.com/orvo-sh/orvo/apps/ingest/internal/infra/postgres/db"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/apperr"
)

type CheckSignalUsageInput struct {
	OrganizationID string
	AppID          string
	Signal         ReservationSignal
	Bytes          int64
}
type SignalPolicy struct {
	RetentionDays int
	PeriodStart   time.Time
}
type policySnapshot struct {
	Billing     pgdb.GetBillingStateRow
	PeriodStart time.Time
	Limit       int64
	Used        int64
	Overage     bool
	Budget      *int64
	LogsDays    int
	TracesDays  int
	MetricsDays int
}

// Admission is intentionally a soft quota check: no usage reservation and no
// per-request row lock. Usage is incremented only by the durable writer.
func (s *service) CheckSignalUsage(ctx context.Context, in CheckSignalUsageInput) (*SignalPolicy, apperr.Error) {
	p, err := s.cache.Get(ctx, in.OrganizationID, func(ctx context.Context) (policySnapshot, error) {
		var p policySnapshot
		var err error
		p.Billing, err = s.postgres.Queries().GetBillingState(ctx, in.OrganizationID)
		if err != nil {
			return p, err
		}
		err = s.postgres.Pool().QueryRow(ctx, `SELECT current_period_start,ingest_limit_bytes,logs_ingested_bytes+traces_ingested_bytes+metrics_ingested_bytes,ingest_overage_enabled,ingest_overage_budget_cents::bigint,logs_retention_days,traces_retention_days,metrics_retention_days FROM organization_usage WHERE organization_id=$1`, in.OrganizationID).Scan(&p.PeriodStart, &p.Limit, &p.Used, &p.Overage, &p.Budget, &p.LogsDays, &p.TracesDays, &p.MetricsDays)
		return p, err
	})
	if err != nil {
		return nil, errs.ErrDependencyUnavailable
	}
	// Re-evaluate time-based eligibility even while the snapshot is fresh.
	if !HasBillingAccess(p.Billing) {
		return nil, errs.ErrBillingRequired
	}
	next := p.Used + in.Bytes
	if next > p.Limit {
		if p.Billing.PlanKey != "pro" || (p.Billing.Status != "active" && p.Billing.Status != "past_due") || !p.Overage {
			return nil, errs.ErrBillingQuotaExceeded
		}
		if p.Budget != nil && float64(next-p.Limit)*32/float64(1024*1024*1024) > float64(*p.Budget) {
			return nil, errs.ErrBillingQuotaExceeded
		}
	}
	days := p.LogsDays
	switch in.Signal {
	case ReservationSignal_Traces:
		days = p.TracesDays
	case ReservationSignal_Metrics:
		days = p.MetricsDays
	}
	return &SignalPolicy{RetentionDays: days, PeriodStart: p.PeriodStart}, nil
}
