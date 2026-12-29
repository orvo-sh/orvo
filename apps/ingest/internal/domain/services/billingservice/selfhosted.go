package billingservice

import (
	"context"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/apperr"
	"time"
)

// SelfHosted admits authenticated telemetry without a subscription quota.
// PeriodStart preserves the durable envelope's accounting metadata contract.
type SelfHosted struct{ RetentionDays int }

func (s SelfHosted) CheckSignalUsage(context.Context, CheckSignalUsageInput) (*SignalPolicy, apperr.Error) {
	now := time.Now().UTC()
	return &SignalPolicy{RetentionDays: s.RetentionDays, PeriodStart: time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC)}, nil
}
