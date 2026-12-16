package ingest_test

import (
	"context"
	"math"
	"testing"

	chdriver "github.com/ClickHouse/clickhouse-go/v2/lib/driver"
	metricspb "go.opentelemetry.io/proto/otlp/metrics/v1"

	chclient "github.com/orvo-sh/orvo/apps/ingest/internal/infra/clickhouse"
	pgclient "github.com/orvo-sh/orvo/apps/ingest/internal/infra/postgres"
	"github.com/orvo-sh/orvo/apps/ingest/test"
)

func TestIngestMetrics(t *testing.T) {
	withIngestFlowEnv(t, func(ctx context.Context, addr string, postgresDB *pgclient.Client, clickhouseDB *chclient.Client, clickhouseRaw chdriver.Conn) {
		metricsApp, err := test.SeedApp(ctx, postgresDB, test.SeedAppInput{
			Suffix:     "metrics",
			Plan:       "pro",
			Status:     "active",
			LimitBytes: 1024 * 1024,
		})
		if err != nil {
			t.Fatalf("seed metrics app: %v", err)
		}

		metricsBody := mustMarshal(t, buildMetricsRequest())
		special := buildMetricsRequest()
		gauge := special.ResourceMetrics[0].ScopeMetrics[0].Metrics[0].GetGauge()
		stamp := gauge.DataPoints[0].TimeUnixNano
		gauge.DataPoints = nil
		for i, value := range []float64{math.NaN(), math.Inf(1), math.Inf(-1)} {
			gauge.DataPoints = append(gauge.DataPoints, &metricspb.NumberDataPoint{TimeUnixNano: stamp + uint64(i)*1000000, Value: &metricspb.NumberDataPoint_AsDouble{AsDouble: value}})
		}
		specialBody := mustMarshal(t, special)

		test.Run(t, test.RunConfig{
			Addr:          addr,
			PostgresDB:    postgresDB,
			ClickhouseDB:  clickhouseDB,
			ClickhouseRaw: clickhouseRaw,
			Tests: []test.Test{
				{
					Name:  "valid non-finite metric values survive durable transport",
					Input: test.HttpRequest{Method: "POST", URL: "/v1/metrics", Body: specialBody, Headers: map[string]string{"Authorization": "Bearer " + metricsApp.IngestionKey, "Content-Type": "application/x-protobuf"}},
					Validators: []test.Validator{
						test.HttpStatusCodeValidator(200),
						test.EventuallyClickhouseDBValidator(test.NewClickhouseDBValidatorInput{
							Name: "IEEE values are preserved", Query: "SELECT countIf(isNaN(value_double)) AS nan, countIf(isInfinite(value_double) AND value_double>0) AS positive_inf, countIf(isInfinite(value_double) AND value_double<0) AS negative_inf FROM metrics_raw WHERE app_id=?", Args: []any{metricsApp.AppID},
							Expected: []test.Row{{"nan": uint64(1), "positive_inf": uint64(1), "negative_inf": uint64(1)}},
						}),
					},
				},
				{
					Name: "successful metrics ingest",
					Input: test.HttpRequest{
						Method: "POST",
						URL:    "/v1/metrics",
						Body:   metricsBody,
						Headers: map[string]string{
							"Authorization": "Bearer " + metricsApp.IngestionKey,
							"Content-Type":  "application/x-protobuf",
						},
					},
					Validators: []test.Validator{
						test.HttpStatusCodeValidator(200),
						test.EventuallyPostgresDBValidator(test.NewPostgresDBValidatorInput{
							Name:  "metrics usage is reserved",
							Query: "SELECT metrics_ingested_bytes FROM organization_usage WHERE organization_id = $1",
							Args:  []any{metricsApp.OrganizationID},
							Expected: []test.Row{{
								"metrics_ingested_bytes": int64(len(metricsBody) + len(specialBody)),
							}},
						}),
						test.EventuallyPostgresDBValidator(test.NewPostgresDBValidatorInput{
							Name:  "metrics first received is marked",
							Query: "SELECT COUNT(*) AS count FROM app WHERE id = $1 AND metrics_first_received_at IS NOT NULL",
							Args:  []any{metricsApp.AppID},
							Expected: []test.Row{{
								"count": int64(1),
							}},
						}),
						test.EventuallyClickhouseDBValidator(test.NewClickhouseDBValidatorInput{
							Name:  "metric row is written",
							Query: "SELECT app_id, ingestion_key_id, metric_name, entity_kind, host_name, service_name FROM metrics_raw WHERE app_id = ? AND isFinite(value_double)",
							Args:  []any{metricsApp.AppID},
							Expected: []test.Row{{
								"app_id":           metricsApp.AppID,
								"ingestion_key_id": metricsApp.IngestionKeyID,
								"metric_name":      "system.cpu.utilization",
								"entity_kind":      "host",
								"host_name":        "host-1",
								"service_name":     "infra-agent",
							}},
						}),
					},
				},
			},
		})
	})
}
