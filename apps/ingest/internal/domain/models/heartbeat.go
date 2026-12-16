package models

import "time"

type HeartbeatCheckIn struct {
	ID                 string
	AppID              string
	HeartbeatMonitorID string
	CheckedInAt        time.Time
}
