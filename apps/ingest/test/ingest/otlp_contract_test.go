package ingest_test

import (
	"bytes"
	"compress/gzip"
	"context"
	"net/http"
	"testing"

	chdriver "github.com/ClickHouse/clickhouse-go/v2/lib/driver"
	"google.golang.org/protobuf/proto"

	chclient "github.com/orvo-sh/orvo/apps/ingest/internal/infra/clickhouse"
	pgclient "github.com/orvo-sh/orvo/apps/ingest/internal/infra/postgres"
	"github.com/orvo-sh/orvo/apps/ingest/test"
)

// The signal-specific tests own field mapping, JSON correlation, and billing policies.
// This matrix makes the shared public request boundary consistent across all three signals.
func TestOTLPRequestContract(t *testing.T) {
	withIngestFlowEnv(t, func(ctx context.Context, addr string, postgresDB *pgclient.Client, clickhouseDB *chclient.Client, clickhouseRaw chdriver.Conn) {
		oversized := gzipBody(t, bytes.Repeat([]byte{'x'}, 10*1024*1024+1))
		for _, signal := range []struct {
			name  string
			table string
			build func() proto.Message
		}{
			{"logs", "logs_raw", func() proto.Message { return buildLogsRequest() }},
			{"traces", "traces_raw", func() proto.Message { return buildTracesRequest() }},
			{"metrics", "metrics_raw", func() proto.Message { return buildMetricsRequest() }},
		} {
			t.Run(signal.name, func(t *testing.T) {
				app, err := test.SeedApp(ctx, postgresDB, test.SeedAppInput{
					Suffix: "contract-" + signal.name,
					Plan:   "pro", Status: "active", LimitBytes: 1 << 30,
				})
				if err != nil {
					t.Fatalf("seed app: %v", err)
				}
				body := mustMarshal(t, signal.build())
				request := func(key, encoding string, payload []byte) test.HttpRequest {
					headers := map[string]string{"Content-Type": "application/x-protobuf"}
					if key != "" {
						headers["Authorization"] = "Bearer " + key
					}
					if encoding != "" {
						headers["Content-Encoding"] = encoding
					}
					return test.HttpRequest{Method: http.MethodPost, URL: "/v1/" + signal.name, Headers: headers, Body: payload}
				}
				usage := func(want int64) test.Validator {
					column := signal.name + "_ingested_bytes"
					return test.EventuallyPostgresDBValidator(test.NewPostgresDBValidatorInput{
						Name: "accepted decoded bytes only", Query: "SELECT " + column + " AS bytes FROM organization_usage WHERE organization_id = $1",
						Args: []any{app.OrganizationID}, Expected: []test.Row{{"bytes": want}},
					})
				}
				run := func(cases ...test.Test) {
					test.Run(t, test.RunConfig{Addr: addr, PostgresDB: postgresDB, ClickhouseDB: clickhouseDB, ClickhouseRaw: clickhouseRaw, Tests: cases})
				}
				for _, failure := range []struct {
					name   string
					input  test.HttpRequest
					status int
					code   string
				}{
					{"missing key", request("", "", body), http.StatusUnauthorized, "invalid_ingestion_key"},
					{"unknown key", request("ing_test_unknown", "", body), http.StatusUnauthorized, "ingestion_key_not_found"},
					{"malformed payload", request(app.IngestionKey, "", []byte{0xff}), http.StatusBadRequest, "malformed_payload"},
					{"decoded body over limit", request(app.IngestionKey, "gzip", oversized), http.StatusRequestEntityTooLarge, "payload_too_large"},
				} {
					run(test.Test{Name: failure.name, Input: failure.input, Validators: []test.Validator{
						test.HttpStatusCodeValidator(failure.status),
						test.HttpJsonBodyValidator("stable error code", func(t *testing.T, body map[string]any) {
							if body["error"] != failure.code {
								t.Fatalf("got error %q; want %q", body["error"], failure.code)
							}
						}),
						usage(0),
					}})
				}
				run(test.Test{
					Name:  "valid gzip reaches ClickHouse in its tenant and meters decoded bytes",
					Input: request(app.IngestionKey, "gzip", gzipBody(t, body)),
					Validators: []test.Validator{
						test.HttpStatusCodeValidator(http.StatusOK),
						usage(int64(len(body))),
						test.EventuallyClickhouseDBValidator(test.NewClickhouseDBValidatorInput{
							Name:     "written to requested app with its declared environment and version",
							Query:    "SELECT DISTINCT app_id, ingestion_key_id, deployment_environment, resource_attributes['service.version'] AS service_version FROM " + signal.table + " WHERE app_id = ?",
							Args:     []any{app.AppID},
							Expected: []test.Row{{"app_id": app.AppID, "ingestion_key_id": app.IngestionKeyID, "deployment_environment": "production", "service_version": "checkout-build-v1"}},
						}),
					},
				})
				run(test.Test{
					Name: "previously used key stops working immediately on revocation",
					PreHook: func(ctx context.Context) error {
						_, err := postgresDB.Pool().Exec(ctx, "UPDATE ingestion_key SET revoked_at = now() WHERE id = $1", app.IngestionKeyID)
						return err
					},
					Input:      request(app.IngestionKey, "", body),
					Validators: []test.Validator{test.HttpStatusCodeValidator(http.StatusUnauthorized), usage(int64(len(body)))},
				})
			})
		}
	})
}

func gzipBody(t *testing.T, body []byte) []byte {
	t.Helper()
	var buf bytes.Buffer
	writer := gzip.NewWriter(&buf)
	if _, err := writer.Write(body); err != nil {
		t.Fatalf("gzip body: %v", err)
	}
	if err := writer.Close(); err != nil {
		t.Fatalf("finish gzip body: %v", err)
	}
	return buf.Bytes()
}
