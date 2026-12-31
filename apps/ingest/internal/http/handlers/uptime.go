package handlers

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"time"

	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/errs"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/services/ingestservice"
	httphelpers "github.com/orvo-sh/orvo/apps/ingest/internal/http/helpers"
)

// A batch holds at most 1,000 results of a few hundred bytes each.
const maxUptimeResultsBodyBytes int64 = 2 * 1024 * 1024

// NewUptimeTargetsHandler serves the monitors probers should run. The ETag
// covers the targets only, so an unchanged list answers 304 to a prober that
// sends If-None-Match.
func NewUptimeTargetsHandler(ingestService ingestservice.Service) http.HandlerFunc {
	return func(writer http.ResponseWriter, request *http.Request) {
		if request.Method != http.MethodGet {
			writer.WriteHeader(http.StatusMethodNotAllowed)
			return
		}

		targets, appErr := ingestService.ListUptimeTargets(request.Context())
		if appErr != nil {
			httphelpers.WriteAppErr(writer, appErr)
			return
		}

		if targets == nil {
			targets = []ingestservice.UptimeTarget{}
		}
		encoded, err := json.Marshal(targets)
		if err != nil {
			httphelpers.WriteAppErr(writer, errs.ErrInternal)
			return
		}
		digest := sha256.Sum256(encoded)
		etag := `"` + hex.EncodeToString(digest[:16]) + `"`

		writer.Header().Set("ETag", etag)
		writer.Header().Set("Cache-Control", "no-store")
		if request.Header.Get("If-None-Match") == etag {
			writer.WriteHeader(http.StatusNotModified)
			return
		}
		httphelpers.WriteJSON(writer, http.StatusOK, map[string]any{
			"generatedAt": time.Now().UTC().Format(time.RFC3339),
			"targets":     json.RawMessage(encoded),
		})
	}
}

// NewUptimeResultsHandler stores one prober batch. A 400 tells the prober the
// batch can never be accepted, so it drops it instead of retrying forever.
func NewUptimeResultsHandler(ingestService ingestservice.Service) http.HandlerFunc {
	return func(writer http.ResponseWriter, request *http.Request) {
		if request.Method != http.MethodPost {
			writer.WriteHeader(http.StatusMethodNotAllowed)
			return
		}

		request.Body = http.MaxBytesReader(writer, request.Body, maxUptimeResultsBodyBytes)
		body, err := io.ReadAll(request.Body)
		if err != nil {
			var maxBytesError *http.MaxBytesError
			if errors.As(err, &maxBytesError) {
				httphelpers.WriteAppErr(writer, errs.ErrPayloadTooLarge)
				return
			}
			httphelpers.WriteAppErr(writer, errs.ErrMalformedPayload)
			return
		}

		var input ingestservice.UptimeResultsInput
		if err := json.Unmarshal(body, &input); err != nil {
			httphelpers.WriteAppErr(writer, errs.ErrMalformedPayload)
			return
		}

		summary, appErr := ingestService.IngestUptimeResults(request.Context(), input)
		if appErr != nil {
			httphelpers.WriteAppErr(writer, appErr)
			return
		}
		httphelpers.WriteJSON(writer, http.StatusAccepted, summary)
	}
}
