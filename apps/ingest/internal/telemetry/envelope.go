package telemetry

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"time"

	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/models"
)

// Version 2 adds lossless non-finite metric doubles. Readers retain v1 support
// while old producers and pending deliveries drain.
const Version = 2

// Leave room for NATS headers under the server's 16 MiB max_payload.
const MaxEnvelopeBytes = 15 * 1024 * 1024

var ErrTooLarge = errors.New("telemetry envelope exceeds queue message limit")

// Envelope is the versioned boundary between independently deployed producers
// and consumers. It contains no ingestion credentials.
type Envelope struct {
	Version        int                         `json:"version"`
	ID             string                      `json:"id"`
	OrganizationID string                      `json:"organization_id,omitempty"`
	AppID          string                      `json:"app_id"`
	Signal         string                      `json:"signal"`
	AcceptedBytes  int64                       `json:"accepted_bytes"`
	PeriodStart    time.Time                   `json:"period_start"`
	ReceivedAt     time.Time                   `json:"received_at"`
	Logs           *models.LogsMessage         `json:"logs,omitempty"`
	Traces         *models.TracesMessage       `json:"traces,omitempty"`
	Metrics        *models.MetricsMessage      `json:"metrics,omitempty"`
	Heartbeat      *models.HeartbeatCheckIn    `json:"heartbeat,omitempty"`
	Uptime         *models.UptimeChecksMessage `json:"uptime,omitempty"`
}

// Unmetered signals are product checks, not customer telemetry: no organization
// accounting, and the app's owner is not re-checked against the envelope.
func Unmetered(signal string) bool {
	return signal == "heartbeats" || signal == "uptime"
}

type Publisher interface {
	Publish(context.Context, Envelope) error
}

func (e Envelope) Validate() error {
	if (e.Version != 1 && e.Version != Version) || e.ID == "" || e.AppID == "" || e.ReceivedAt.IsZero() || e.AcceptedBytes < 0 {
		return errors.New("invalid telemetry envelope metadata")
	}
	count := 0
	for _, exists := range []bool{e.Logs != nil, e.Traces != nil, e.Metrics != nil, e.Heartbeat != nil, e.Uptime != nil} {
		if exists {
			count++
		}
	}
	if count != 1 {
		return errors.New("telemetry envelope must contain exactly one signal")
	}
	switch e.Signal {
	case "logs":
		if e.Logs == nil || e.Logs.AppID != e.AppID {
			return errors.New("invalid logs envelope")
		}
	case "traces":
		if e.Traces == nil || e.Traces.AppID != e.AppID {
			return errors.New("invalid traces envelope")
		}
	case "metrics":
		if e.Metrics == nil || e.Metrics.AppID != e.AppID {
			return errors.New("invalid metrics envelope")
		}
	case "heartbeats":
		if e.Heartbeat == nil || e.Heartbeat.AppID != e.AppID || e.AcceptedBytes != 0 {
			return errors.New("invalid heartbeat envelope")
		}
	case "uptime":
		if e.Uptime == nil || e.Uptime.AppID != e.AppID || e.AcceptedBytes != 0 || len(e.Uptime.Checks) == 0 {
			return errors.New("invalid uptime envelope")
		}
	default:
		return fmt.Errorf("unsupported telemetry envelope signal")
	}
	if !Unmetered(e.Signal) && (e.OrganizationID == "" || e.PeriodStart.IsZero()) {
		return errors.New("missing telemetry accounting metadata")
	}
	return nil
}

func Encode(e Envelope) ([]byte, error) {
	if err := e.Validate(); err != nil {
		return nil, err
	}
	// Check repeated resource attributes a record at a time before marshaling the
	// complete envelope. A small OTLP body can expand into enormous JSON rows.
	total := 4096
	add := func(v any) error {
		b, err := json.Marshal(v)
		if err != nil {
			return err
		}
		total += len(b) + 1
		if total > MaxEnvelopeBytes {
			return ErrTooLarge
		}
		return nil
	}
	count := 0
	if e.Logs != nil {
		count = len(e.Logs.Records)
		for _, r := range e.Logs.Records {
			if err := add(r); err != nil {
				return nil, err
			}
		}
	}
	if e.Traces != nil {
		count = len(e.Traces.Spans)
		for _, r := range e.Traces.Spans {
			if err := add(r); err != nil {
				return nil, err
			}
		}
	}
	if e.Metrics != nil {
		count = len(e.Metrics.Points)
		for _, r := range e.Metrics.Points {
			if err := add(r); err != nil {
				return nil, err
			}
		}
	}
	if e.Uptime != nil {
		count = len(e.Uptime.Checks)
	}
	if count > 10000 {
		return nil, ErrTooLarge
	}
	b, err := json.Marshal(e)
	if err != nil {
		return nil, err
	}
	if len(b) > MaxEnvelopeBytes {
		return nil, ErrTooLarge
	}
	return b, nil
}

func Decode(b []byte) (Envelope, error) {
	var e Envelope
	if len(b) > MaxEnvelopeBytes {
		return e, ErrTooLarge
	}
	if err := json.Unmarshal(b, &e); err != nil {
		return e, errors.New("invalid telemetry envelope encoding")
	}
	return e, e.Validate()
}

// IDs are fixed before insertion, including on redelivery by another writer.
func RecordID(receipt, signal string, index int) string {
	var inputBuf [128]byte
	b := append(inputBuf[:0], receipt...)
	b = append(b, '/')
	b = append(b, signal...)
	b = append(b, '/')
	b = strconv.AppendInt(b, int64(index), 10)
	h := sha256.Sum256(b)

	var outBuf [48]byte
	out := append(outBuf[:0], signal...)
	out = append(out, '_')
	start := len(out)
	out = out[:start+32]
	hex.Encode(out[start:], h[:16])
	return string(out)
}
