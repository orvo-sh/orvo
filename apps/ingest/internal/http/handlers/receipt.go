package handlers

import (
	"crypto/sha256"
	"encoding/hex"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/models"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/util"
	"net/http"
	"time"
)

// Standard OTLP has no request ID. An optional caller-supplied key recognizes
// retries across replicas; scope it to the tenant, signal, and exact body.
func receiptMeta(r *http.Request, resolved models.ResolvedIngestionKey, body []byte, signal string) models.MessageMeta {
	id := util.GenerateID("tel")
	if key := r.Header.Get("Idempotency-Key"); key != "" && len(key) <= 255 {
		h := sha256.New()
		for _, part := range []string{resolved.AppID, resolved.IngestionKeyID, signal, key} {
			h.Write([]byte(part))
			h.Write([]byte{0})
		}
		h.Write(body)
		id = "tel_" + hex.EncodeToString(h.Sum(nil))
	}
	return models.MessageMeta{ID: id, ReceivedAt: time.Now().UTC()}
}
