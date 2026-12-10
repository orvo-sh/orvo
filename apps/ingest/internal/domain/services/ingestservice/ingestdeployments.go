package ingestservice

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"log/slog"
	"net/url"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/errs"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/models"
	pgdb "github.com/orvo-sh/orvo/apps/ingest/internal/infra/postgres/db"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/apperr"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/pgutil"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/util"
)

type IngestDeploymentInput struct {
	ResolvedIngestionKey models.ResolvedIngestionKey
	IdempotencyKey       string
	Service              string
	Environment          string
	Version              string
	CommitSha            string
	CommitMessage        string
	RepositoryUrl        string
	Author               string
	AuthorAvatarUrl      string
	Status               string
	DeployedAt           *time.Time
}

type IngestDeploymentResult struct {
	ID          string    `json:"id"`
	Service     string    `json:"service"`
	Environment string    `json:"environment"`
	Version     string    `json:"version"`
	Status      string    `json:"status"`
	DeployedAt  time.Time `json:"deployedAt"`
	Created     bool      `json:"created"`
}

func (service *service) IngestDeployment(
	ctx context.Context,
	input IngestDeploymentInput,
) (*IngestDeploymentResult, apperr.Error) {
	serviceName := strings.TrimSpace(input.Service)
	environment := strings.TrimSpace(input.Environment)
	version := strings.TrimSpace(input.Version)
	commitSha := strings.TrimSpace(input.CommitSha)
	commitMessage := strings.TrimSpace(input.CommitMessage)
	repositoryURL := strings.TrimSpace(input.RepositoryUrl)
	author := strings.TrimSpace(input.Author)
	authorAvatarURL := strings.TrimSpace(input.AuthorAvatarUrl)
	explicitIdempotencyKey := strings.TrimSpace(input.IdempotencyKey)
	rawStatus := strings.TrimSpace(input.Status)

	if serviceName == "" || utf8.RuneCountInString(serviceName) > 128 {
		return nil, errs.ErrMalformedPayload
	}
	if environment == "" || utf8.RuneCountInString(environment) > 64 {
		return nil, errs.ErrMalformedPayload
	}
	if version == "" || utf8.RuneCountInString(version) > 128 {
		return nil, errs.ErrMalformedPayload
	}
	if utf8.RuneCountInString(commitSha) > 64 {
		return nil, errs.ErrMalformedPayload
	}
	if utf8.RuneCountInString(commitMessage) > 1000 {
		return nil, errs.ErrMalformedPayload
	}
	if utf8.RuneCountInString(author) > 128 {
		return nil, errs.ErrMalformedPayload
	}
	if utf8.RuneCountInString(explicitIdempotencyKey) > 255 {
		return nil, errs.ErrMalformedPayload
	}

	if repositoryURL != "" {
		if len(repositoryURL) > 512 || !isValidHTTPURL(repositoryURL, false) {
			return nil, errs.ErrMalformedPayload
		}
	}
	if authorAvatarURL != "" {
		if len(authorAvatarURL) > 512 || !isValidHTTPURL(authorAvatarURL, true) {
			return nil, errs.ErrMalformedPayload
		}
	}

	status, ok := parseDeploymentStatus(rawStatus)
	if !ok {
		return nil, errs.ErrMalformedPayload
	}

	deployedAtParam := pgtype.Timestamp{Valid: false}
	if input.DeployedAt != nil {
		utcTime := input.DeployedAt.UTC()
		if utcTime.After(time.Now().UTC().Add(24 * time.Hour)) {
			return nil, errs.ErrMalformedPayload
		}
		deployedAtParam = pgutil.Timestamp(utcTime)
	}

	idempotencyKey := computeDeploymentIdempotencyKey(
		explicitIdempotencyKey,
		serviceName,
		environment,
		version,
		commitSha,
	)

	row, err := service.postgres.Queries().UpsertDeployment(ctx, pgdb.UpsertDeploymentParams{
		ID:              util.GenerateID("dep"),
		AppID:           input.ResolvedIngestionKey.AppID,
		IdempotencyKey:  idempotencyKey,
		Service:         serviceName,
		Environment:     environment,
		Version:         version,
		CommitSha:       optionalText(commitSha),
		CommitMessage:   optionalText(commitMessage),
		RepositoryUrl:   optionalText(repositoryURL),
		Author:          optionalText(author),
		AuthorAvatarUrl: optionalText(authorAvatarURL),
		Status:          status,
		DeployedAt:      deployedAtParam,
	})
	if err != nil {
		service.logger.ErrorContext(ctx, "IngestDeployment: failed to persist deployment",
			slog.String("app_id", input.ResolvedIngestionKey.AppID),
			slog.String("service", serviceName),
			slog.String("environment", environment),
			slog.Any("error", err),
		)
		return nil, errs.ErrInternal
	}

	service.logger.InfoContext(ctx, "IngestDeployment: recorded deployment",
		slog.String("app_id", row.AppID),
		slog.String("deployment_id", row.ID),
		slog.String("service", row.Service),
		slog.String("environment", row.Environment),
		slog.String("status", string(row.Status)),
		slog.Bool("created", row.Created),
	)

	return &IngestDeploymentResult{
		ID:          row.ID,
		Service:     row.Service,
		Environment: row.Environment,
		Version:     row.Version,
		Status:      string(row.Status),
		DeployedAt:  row.DeployedAt.Time.UTC(),
		Created:     row.Created,
	}, nil
}

func parseDeploymentStatus(raw string) (pgdb.DeploymentStatus, bool) {
	if raw == "" {
		return pgdb.DeploymentStatusSuccess, true
	}
	switch pgdb.DeploymentStatus(raw) {
	case pgdb.DeploymentStatusInProgress,
		pgdb.DeploymentStatusSuccess,
		pgdb.DeploymentStatusFailed,
		pgdb.DeploymentStatusRolledBack:
		return pgdb.DeploymentStatus(raw), true
	default:
		return "", false
	}
}

func isValidHTTPURL(raw string, requireHTTPS bool) bool {
	parsed, err := url.ParseRequestURI(raw)
	if err != nil || parsed.Host == "" {
		return false
	}
	scheme := strings.ToLower(parsed.Scheme)
	if requireHTTPS {
		return scheme == "https"
	}
	return scheme == "http" || scheme == "https"
}

func optionalText(value string) pgtype.Text {
	if value == "" {
		return pgtype.Text{Valid: false}
	}
	return pgtype.Text{String: value, Valid: true}
}

func computeDeploymentIdempotencyKey(
	explicit string,
	service string,
	environment string,
	version string,
	commitSha string,
) string {
	if explicit != "" {
		return "explicit:" + explicit
	}
	sum := sha256.Sum256([]byte(service + "\x00" + environment + "\x00" + version + "\x00" + commitSha))
	return "auto:" + hex.EncodeToString(sum[:])
}
