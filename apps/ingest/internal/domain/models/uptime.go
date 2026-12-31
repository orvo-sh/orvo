package models

import "time"

// UptimeCheck is one prober result, as stored in ClickHouse uptime_checks.
type UptimeCheck struct {
	MonitorID     string
	Revision      uint32
	Region        string
	Colo          string
	ProberVersion string
	ScheduledAt   time.Time
	CheckedAt     time.Time
	OK            bool
	StatusCode    *uint16
	DurationMs    uint32
	Error         string
	Attempts      uint8
	Redirects     uint8
	Bytes         uint32
}

// UptimeChecksMessage carries one app's checks from one prober batch.
type UptimeChecksMessage struct {
	ID     string
	AppID  string
	Checks []UptimeCheck
}
