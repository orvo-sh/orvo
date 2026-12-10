package billingservice

import (
	pgdb "github.com/orvo-sh/orvo/apps/ingest/internal/infra/postgres/db"
	"time"
)

// HasBillingAccess is shared by every telemetry entrypoint. Grace never applies
// to a trial or an initial failed payment, and expires without a worker update.
func HasBillingAccess(state pgdb.GetBillingStateRow) bool {
	now := time.Now()
	switch state.Status {
	case "active":
		return true
	case "trialing":
		end := state.TrialEnd
		if !end.Valid {
			end = state.PeriodEnd
		}
		return end.Valid && end.Time.After(now)
	case "past_due":
		return state.PaymentGraceEnd.Valid && state.PaymentGraceEnd.Time.After(now)
	default:
		return false
	}
}
