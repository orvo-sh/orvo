package telemetry

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/models"
)

func TestWriterReadsBothEnvelopeVersions(t *testing.T) {
	now := time.Now().UTC()
	envelope := Envelope{ID: "compat-receipt", AppID: "app", OrganizationID: "org", Signal: "logs", ReceivedAt: now, PeriodStart: now, Logs: &models.LogsMessage{MessageMeta: models.MessageMeta{AppID: "app"}}}
	for _, version := range []int{1, Version} {
		envelope.Version = version
		data, err := json.Marshal(envelope)
		if err != nil {
			t.Fatal(err)
		}
		actual, err := Decode(data)
		if err != nil || actual.Version != version {
			t.Fatalf("supported envelope v%d rejected: %v", version, err)
		}
	}
	envelope.Version = Version + 1
	data, err := json.Marshal(envelope)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := Decode(data); err == nil {
		t.Fatal("undefined future envelope version must not be acknowledged")
	}
}
