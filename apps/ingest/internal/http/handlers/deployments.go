package handlers

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/errs"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/services/ingestservice"
	httphelpers "github.com/orvo-sh/orvo/apps/ingest/internal/http/helpers"
	httpmiddleware "github.com/orvo-sh/orvo/apps/ingest/internal/http/middleware"
)

const maxDeploymentBodyBytes int64 = 64 * 1024

type deploymentRequestPayload struct {
	Service         string  `json:"service"`
	Environment     string  `json:"environment"`
	Version         string  `json:"version"`
	CommitSha       string  `json:"commitSha"`
	CommitMessage   string  `json:"commitMessage"`
	RepositoryUrl   string  `json:"repositoryUrl"`
	Author          string  `json:"author"`
	AuthorAvatarUrl string  `json:"authorAvatarUrl"`
	Status          string  `json:"status"`
	DeployedAt      *string `json:"deployedAt"`
	IdempotencyKey  string  `json:"idempotencyKey"`
}

func NewDeploymentsHandler(ingestService ingestservice.Service) http.HandlerFunc {
	return func(writer http.ResponseWriter, request *http.Request) {
		if request.Method != http.MethodPost {
			writer.WriteHeader(http.StatusMethodNotAllowed)
			return
		}

		resolved, ok := httpmiddleware.GetResolvedIngestionKey(request.Context())
		if !ok {
			httphelpers.WriteAppErr(writer, errs.ErrInternal)
			return
		}

		request.Body = http.MaxBytesReader(writer, request.Body, maxDeploymentBodyBytes)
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

		var payload deploymentRequestPayload
		if err := json.Unmarshal(body, &payload); err != nil {
			httphelpers.WriteAppErr(writer, errs.ErrMalformedPayload)
			return
		}

		var deployedAt *time.Time
		if payload.DeployedAt != nil && strings.TrimSpace(*payload.DeployedAt) != "" {
			parsed, err := time.Parse(time.RFC3339, strings.TrimSpace(*payload.DeployedAt))
			if err != nil {
				httphelpers.WriteAppErr(writer, errs.ErrMalformedPayload)
				return
			}
			deployedAt = &parsed
		}

		idempotencyKey := strings.TrimSpace(request.Header.Get("Idempotency-Key"))
		if idempotencyKey == "" {
			idempotencyKey = strings.TrimSpace(payload.IdempotencyKey)
		}

		result, appErr := ingestService.IngestDeployment(request.Context(), ingestservice.IngestDeploymentInput{
			ResolvedIngestionKey: resolved,
			IdempotencyKey:       idempotencyKey,
			Service:              payload.Service,
			Environment:          payload.Environment,
			Version:              payload.Version,
			CommitSha:            payload.CommitSha,
			CommitMessage:        payload.CommitMessage,
			RepositoryUrl:        payload.RepositoryUrl,
			Author:               payload.Author,
			AuthorAvatarUrl:      payload.AuthorAvatarUrl,
			Status:               payload.Status,
			DeployedAt:           deployedAt,
		})
		if appErr != nil {
			httphelpers.WriteAppErr(writer, appErr)
			return
		}

		statusCode := http.StatusOK
		if result.Created {
			statusCode = http.StatusCreated
		}

		httphelpers.WriteJSON(writer, statusCode, map[string]any{
			"id":          result.ID,
			"service":     result.Service,
			"environment": result.Environment,
			"version":     result.Version,
			"status":      result.Status,
			"deployedAt":  result.DeployedAt.Format(time.RFC3339),
			"created":     result.Created,
		})
	}
}
