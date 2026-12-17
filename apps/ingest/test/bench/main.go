package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"log/slog"
	"math"
	"net"
	"os"
	"os/signal"
	"path/filepath"
	"runtime"
	"slices"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"

	ch "github.com/ClickHouse/clickhouse-go/v2"
	chdriver "github.com/ClickHouse/clickhouse-go/v2/lib/driver"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/testcontainers/testcontainers-go"
	tcclickhouse "github.com/testcontainers/testcontainers-go/modules/clickhouse"
	tcpostgres "github.com/testcontainers/testcontainers-go/modules/postgres"
	"github.com/testcontainers/testcontainers-go/wait"

	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/models"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/services/ingestservice"
	chclient "github.com/orvo-sh/orvo/apps/ingest/internal/infra/clickhouse"
	pgclient "github.com/orvo-sh/orvo/apps/ingest/internal/infra/postgres"
	"github.com/orvo-sh/orvo/apps/ingest/internal/telemetry"
)

type BenchReport struct {
	Profile           string                      `json:"profile"`
	PostgresImage     string                      `json:"postgresImage"`
	ClickHouseImage   string                      `json:"clickhouseImage"`
	ClickHouseVersion string                      `json:"clickhouseVersion"`
	NatsImage         string                      `json:"natsImage"`
	GoVersion         string                      `json:"goVersion"`
	PostgresMaxConns  int32                       `json:"postgresMaxConns"`
	Scenarios         map[string]*ScenarioMetrics `json:"scenarios"`
	Outputs           map[string]*ScenarioState   `json:"outputs"`
}

type LatencyStats struct {
	N      int     `json:"n"`
	Mean   float64 `json:"mean"`
	Median float64 `json:"median"`
	P95    float64 `json:"p95"`
	Min    float64 `json:"min"`
	Max    float64 `json:"max"`
}

type ClickHouseStats struct {
	Queries         uint64  `json:"queries"`
	SelectQueries   uint64  `json:"selectQueries"`
	InsertQueries   uint64  `json:"insertQueries"`
	ReadRows        uint64  `json:"readRows"`
	ReadBytes       uint64  `json:"readBytes"`
	WrittenRows     uint64  `json:"writtenRows"`
	WrittenBytes    uint64  `json:"writtenBytes"`
	PeakMemoryBytes uint64  `json:"peakMemoryBytes"`
	CPUMs           float64 `json:"cpuMs"`
	PartsCreated    uint64  `json:"partsCreated"`
}

type PostgresStats struct {
	XactCommit   int64 `json:"xactCommit"`
	XactRollback int64 `json:"xactRollback"`
	Deadlocks    int64 `json:"deadlocks"`
	TupInserted  int64 `json:"tupInserted"`
	TupUpdated   int64 `json:"tupUpdated"`
	BlksRead     int64 `json:"blksRead"`
	BlksHit      int64 `json:"blksHit"`
}

type WriterProcessStats struct {
	CPUUserMs          float64 `json:"cpuUserMs"`
	CPUSysMs           float64 `json:"cpuSysMs"`
	AllocBytes         uint64  `json:"allocBytes"`
	PeakHeapInuseBytes uint64  `json:"peakHeapInuseBytes"`
	NumGC              uint32  `json:"numGC"`
}

type ScenarioMetrics struct {
	Mode                   string             `json:"mode"`
	Envelopes              int                `json:"envelopes"`
	Rows                   int                `json:"rows"`
	ElapsedMs              float64            `json:"elapsedMs"`
	EnvelopesPerSec        float64            `json:"envelopesPerSec"`
	RowsPerSec             float64            `json:"rowsPerSec"`
	AcceptedToQueryableMs  *LatencyStats      `json:"acceptedToQueryableMs"`
	DeliverDurationMs      *LatencyStats      `json:"deliverDurationMs"`
	PeakQueueLagMsgs       uint64             `json:"peakQueueLagMsgs"`
	PeakAckPending         int                `json:"peakAckPending"`
	DeliveryErrors         int64              `json:"deliveryErrors"`
	Redeliveries           int64              `json:"redeliveries"`
	ClickHouse             ClickHouseStats    `json:"clickhouse"`
	Postgres               PostgresStats      `json:"postgres"`
	Writer                 WriterProcessStats `json:"writer"`
}

type TableState struct {
	TotalRows    uint64            `json:"totalRows"`
	PerAppCounts map[string]uint64 `json:"perAppCounts"`
	IDDigest     string            `json:"idDigest"`
}

type OrgUsageState struct {
	LogsBytes    int64 `json:"logsBytes"`
	TracesBytes  int64 `json:"tracesBytes"`
	MetricsBytes int64 `json:"metricsBytes"`
}

type AppFirstSeenState struct {
	Logs       bool `json:"logs"`
	Traces     bool `json:"traces"`
	Metrics    bool `json:"metrics"`
	Heartbeats bool `json:"heartbeats"`
}

type ReceiptSummary struct {
	Total               int64            `json:"total"`
	Delivered           int64            `json:"delivered"`
	Pending             int64            `json:"pending"`
	TotalAcceptedBytes  int64            `json:"totalAcceptedBytes"`
	BySignalAndState    map[string]int64 `json:"bySignalAndState"`
}

type ScenarioState struct {
	Tables              map[string]TableState        `json:"tables"`
	TraceMetrics1mCount uint64                       `json:"traceMetrics1mCount"`
	OrgUsage            map[string]OrgUsageState     `json:"orgUsage"`
	AppFirstSeen        map[string]AppFirstSeenState `json:"appFirstSeen"`
	Receipts            ReceiptSummary               `json:"receipts"`
	FinalStreamMsgs     uint64                       `json:"finalStreamMsgs"`
	FinalAckPending     int                          `json:"finalAckPending"`
}

type seededEntity struct {
	orgID          string
	appID          string
	ingestionKeyID string
	monitorID      string
	periodStart    time.Time
}

type scenarioSpec struct {
	name            string
	mode            string // "drain" or "stream"
	orgs            int
	appsPerOrg      int
	envelopes       int
	rowsPerEnvelope int
	signals         []string
	streamDuration  time.Duration
	publishers      int
}

func main() {
	profile := flag.String("profile", "full", "Benchmark profile: smoke or full")
	outPath := flag.String("out", "", "Output JSON path (default stdout)")
	only := flag.String("only", "", "Substring filter for scenario names")
	chImage := flag.String("clickhouse-image", "clickhouse/clickhouse-server:25.6", "ClickHouse Docker image")
	pgImage := flag.String("postgres-image", "postgres:16-alpine", "PostgreSQL Docker image")
	natsImage := flag.String("nats-image", "nats:2.12.15-alpine", "NATS Docker image")
	pgMaxConns := flag.Int("postgres-max-conns", 4, "PostgreSQL pool MaxConns for writer")
	verbose := flag.Bool("verbose", false, "Log writer warnings and progress")
	flag.Parse()

	if os.Getenv("TESTCONTAINERS_RYUK_DISABLED") == "" {
		_ = os.Setenv("TESTCONTAINERS_RYUK_DISABLED", "true")
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	report, err := runBench(ctx, benchOptions{
		profile:         *profile,
		only:            *only,
		clickhouseImage: *chImage,
		postgresImage:   *pgImage,
		natsImage:       *natsImage,
		pgMaxConns:      int32(*pgMaxConns),
		verbose:         *verbose,
	})
	if err != nil {
		fmt.Fprintf(os.Stderr, "[ingest-bench] error: %v\n", err)
		os.Exit(1)
	}

	encoded, err := json.MarshalIndent(report, "", "  ")
	if err != nil {
		fmt.Fprintf(os.Stderr, "[ingest-bench] marshal error: %v\n", err)
		os.Exit(1)
	}
	encoded = append(encoded, '\n')
	if *outPath != "" {
		if err := os.MkdirAll(filepath.Dir(*outPath), 0o755); err != nil {
			fmt.Fprintf(os.Stderr, "[ingest-bench] mkdir error: %v\n", err)
			os.Exit(1)
		}
		if err := os.WriteFile(*outPath, encoded, 0o644); err != nil {
			fmt.Fprintf(os.Stderr, "[ingest-bench] write error: %v\n", err)
			os.Exit(1)
		}
	} else {
		_, _ = os.Stdout.Write(encoded)
	}
}

type benchOptions struct {
	profile         string
	only            string
	clickhouseImage string
	postgresImage   string
	natsImage       string
	pgMaxConns      int32
	verbose         bool
}

func scenariosForProfile(profile string) ([]scenarioSpec, error) {
	switch profile {
	case "smoke":
		return []scenarioSpec{
			{name: "same_app_tiny_logs", mode: "drain", orgs: 1, appsPerOrg: 1, envelopes: 40, rowsPerEnvelope: 5, signals: []string{"logs"}},
			{name: "multi_app_same_org_mixed", mode: "drain", orgs: 1, appsPerOrg: 4, envelopes: 48, rowsPerEnvelope: 10, signals: []string{"logs", "traces", "metrics", "heartbeats"}},
			{name: "multi_org_tiny_mixed", mode: "drain", orgs: 4, appsPerOrg: 2, envelopes: 64, rowsPerEnvelope: 10, signals: []string{"logs", "traces", "metrics"}},
			{name: "same_app_large_logs", mode: "drain", orgs: 1, appsPerOrg: 1, envelopes: 4, rowsPerEnvelope: 5000, signals: []string{"logs"}},
			{name: "multi_org_large_mixed", mode: "drain", orgs: 3, appsPerOrg: 1, envelopes: 6, rowsPerEnvelope: 2000, signals: []string{"logs", "traces", "metrics"}},
			{name: "steady_stream_lag", mode: "stream", orgs: 4, appsPerOrg: 2, envelopes: 60, rowsPerEnvelope: 20, signals: []string{"logs", "traces", "metrics"}, streamDuration: 600 * time.Millisecond, publishers: 4},
			{name: "same_app_first_burst_contention", mode: "stream", orgs: 1, appsPerOrg: 1, envelopes: 16, rowsPerEnvelope: 5, signals: []string{"logs"}, streamDuration: 0, publishers: 4},
		}, nil
	case "full":
		return []scenarioSpec{
			{name: "same_app_tiny_logs", mode: "drain", orgs: 1, appsPerOrg: 1, envelopes: 200, rowsPerEnvelope: 5, signals: []string{"logs"}},
			{name: "multi_app_same_org_mixed", mode: "drain", orgs: 1, appsPerOrg: 8, envelopes: 240, rowsPerEnvelope: 10, signals: []string{"logs", "traces", "metrics", "heartbeats"}},
			{name: "multi_org_tiny_mixed", mode: "drain", orgs: 8, appsPerOrg: 2, envelopes: 320, rowsPerEnvelope: 10, signals: []string{"logs", "traces", "metrics"}},
			{name: "same_app_large_logs", mode: "drain", orgs: 1, appsPerOrg: 1, envelopes: 20, rowsPerEnvelope: 5000, signals: []string{"logs"}},
			{name: "multi_org_large_mixed", mode: "drain", orgs: 4, appsPerOrg: 1, envelopes: 24, rowsPerEnvelope: 3000, signals: []string{"logs", "traces", "metrics"}},
			{name: "steady_stream_lag", mode: "stream", orgs: 4, appsPerOrg: 2, envelopes: 240, rowsPerEnvelope: 20, signals: []string{"logs", "traces", "metrics"}, streamDuration: 2 * time.Second, publishers: 4},
			{name: "same_app_first_burst_contention", mode: "stream", orgs: 1, appsPerOrg: 1, envelopes: 32, rowsPerEnvelope: 5, signals: []string{"logs"}, streamDuration: 0, publishers: 8},
		}, nil
	default:
		return nil, fmt.Errorf("unknown profile %q (expected smoke or full)", profile)
	}
}

func runBench(ctx context.Context, opts benchOptions) (*BenchReport, error) {
	specs, err := scenariosForProfile(opts.profile)
	if err != nil {
		return nil, err
	}
	if opts.only != "" {
		filtered := make([]scenarioSpec, 0, len(specs))
		for _, s := range specs {
			if strings.Contains(s.name, opts.only) {
				filtered = append(filtered, s)
			}
		}
		if len(filtered) == 0 {
			return nil, fmt.Errorf("no scenarios match --only %q", opts.only)
		}
		specs = filtered
	}

	root, err := findRepoRoot()
	if err != nil {
		return nil, err
	}

	cleanupCtx := func() (context.Context, context.CancelFunc) {
		return context.WithTimeout(context.Background(), 30*time.Second)
	}

	fmt.Fprintf(os.Stderr, "[ingest-bench] starting disposable Postgres (%s), ClickHouse (%s), NATS (%s)...\n", opts.postgresImage, opts.clickhouseImage, opts.natsImage)

	// Start PostgreSQL
	pgContainer, err := tcpostgres.Run(
		ctx,
		opts.postgresImage,
		tcpostgres.WithDatabase("orvo_ingest_bench"),
		tcpostgres.WithUsername("postgres"),
		tcpostgres.WithPassword("password"),
		tcpostgres.BasicWaitStrategies(),
	)
	if err != nil {
		return nil, fmt.Errorf("start postgres: %w", err)
	}
	defer func() {
		c, cancel := cleanupCtx()
		defer cancel()
		_ = pgContainer.Terminate(c)
	}()

	pgConnStr, err := pgContainer.ConnectionString(ctx, "sslmode=disable")
	if err != nil {
		return nil, fmt.Errorf("postgres conn string: %w", err)
	}
	adminPG, err := pgxpool.New(ctx, pgConnStr)
	if err != nil {
		return nil, fmt.Errorf("admin postgres pool: %w", err)
	}
	defer adminPG.Close()
	if err := applyPostgresMigrations(ctx, adminPG, root); err != nil {
		return nil, err
	}

	writerPG, err := pgclient.New(ctx, pgclient.Config{URL: pgConnStr, MaxConns: opts.pgMaxConns})
	if err != nil {
		return nil, fmt.Errorf("writer postgres client: %w", err)
	}
	defer writerPG.Close()

	// Start ClickHouse
	chContainer, err := tcclickhouse.Run(
		ctx,
		opts.clickhouseImage,
		tcclickhouse.WithDatabase("orvo_ingest_bench"),
		tcclickhouse.WithUsername("default"),
		tcclickhouse.WithPassword("password"),
	)
	if err != nil {
		return nil, fmt.Errorf("start clickhouse: %w", err)
	}
	defer func() {
		c, cancel := cleanupCtx()
		defer cancel()
		_ = chContainer.Terminate(c)
	}()

	chHost, err := chContainer.Host(ctx)
	if err != nil {
		return nil, err
	}
	chNativePort, err := chContainer.MappedPort(ctx, "9000")
	if err != nil {
		return nil, err
	}
	chHTTPPort, err := chContainer.MappedPort(ctx, "8123")
	if err != nil {
		return nil, err
	}
	rawCH, err := ch.Open(&ch.Options{
		Addr: []string{net.JoinHostPort(chHost, chNativePort.Port())},
		Auth: ch.Auth{Database: "orvo_ingest_bench", Username: "default", Password: "password"},
	})
	if err != nil {
		return nil, fmt.Errorf("open raw clickhouse: %w", err)
	}
	defer rawCH.Close()
	if err := rawCH.Ping(ctx); err != nil {
		return nil, fmt.Errorf("ping clickhouse: %w", err)
	}
	if err := applyClickhouseMigrations(ctx, rawCH, root); err != nil {
		return nil, err
	}

	var chVersion string
	if err := rawCH.QueryRow(ctx, "SELECT version()").Scan(&chVersion); err != nil {
		chVersion = "unknown"
	}

	// Production uses HTTP ClickHouse URL!
	chHTTPDSN := fmt.Sprintf("http://default:password@%s/orvo_ingest_bench", net.JoinHostPort(chHost, chHTTPPort.Port()))
	writerCH, err := chclient.New(ctx, chHTTPDSN)
	if err != nil {
		return nil, fmt.Errorf("writer clickhouse client: %w", err)
	}
	defer writerCH.Close()

	// Start NATS JetStream with file storage + sync_interval: always
	tmpDir, err := os.MkdirTemp("", "orvo-ingest-bench-nats-*")
	if err != nil {
		return nil, err
	}
	defer os.RemoveAll(tmpDir)
	natsConf := filepath.Join(tmpDir, "nats.conf")
	if err := os.WriteFile(natsConf, []byte("listen: 0.0.0.0:4222\nmax_payload: 16777216\njetstream {\n store_dir: /data\n sync_interval: always\n max_file_store: 4GB\n max_memory_store: 128MB\n}\n"), 0o600); err != nil {
		return nil, err
	}
	natsContainer, err := testcontainers.GenericContainer(ctx, testcontainers.GenericContainerRequest{
		ContainerRequest: testcontainers.ContainerRequest{
			Image:        opts.natsImage,
			ExposedPorts: []string{"4222/tcp"},
			Cmd:          []string{"-c", "/etc/nats/nats.conf"},
			Files:        []testcontainers.ContainerFile{{HostFilePath: natsConf, ContainerFilePath: "/etc/nats/nats.conf", FileMode: 0o644}},
			WaitingFor:   wait.ForLog("Server is ready").WithStartupTimeout(30 * time.Second),
		},
		Started: true,
	})
	if err != nil {
		return nil, fmt.Errorf("start nats: %w", err)
	}
	defer func() {
		c, cancel := cleanupCtx()
		defer cancel()
		_ = natsContainer.Terminate(c)
	}()

	natsHost, err := natsContainer.Host(ctx)
	if err != nil {
		return nil, err
	}
	natsPort, err := natsContainer.MappedPort(ctx, "4222")
	if err != nil {
		return nil, err
	}
	queueCfg := telemetry.QueueConfig{URL: "nats://" + net.JoinHostPort(natsHost, natsPort.Port())}
	pubQueue, err := telemetry.Connect(ctx, queueCfg)
	if err != nil {
		return nil, err
	}
	defer pubQueue.Close()

	provBytes, err := os.ReadFile(filepath.Join(root, "apps/ingest/config/telemetry.local.json"))
	if err != nil {
		return nil, err
	}
	var provCfg telemetry.ProvisionConfig
	if err := json.Unmarshal(provBytes, &provCfg); err != nil {
		return nil, err
	}
	if err := pubQueue.Provision(ctx, provCfg); err != nil {
		return nil, err
	}

	writerQueue, err := telemetry.Connect(ctx, queueCfg)
	if err != nil {
		return nil, err
	}
	defer writerQueue.Close()

	var logWriter io.Writer = io.Discard
	if opts.verbose {
		logWriter = os.Stderr
	}
	logger := slog.New(slog.NewTextHandler(logWriter, &slog.HandlerOptions{Level: slog.LevelWarn}))

	report := &BenchReport{
		Profile:           opts.profile,
		PostgresImage:     opts.postgresImage,
		ClickHouseImage:   opts.clickhouseImage,
		ClickHouseVersion: chVersion,
		NatsImage:         opts.natsImage,
		GoVersion:         runtime.Version(),
		PostgresMaxConns:  opts.pgMaxConns,
		Scenarios:         make(map[string]*ScenarioMetrics, len(specs)),
		Outputs:           make(map[string]*ScenarioState, len(specs)),
	}

	baseTime := time.Now().UTC().Truncate(time.Second)

	// Warm up PG/CH/NATS connections with one tiny throwaway delivery so JIT/pool init doesn't skew Scenario 1
	if err := warmupPipeline(ctx, adminPG, writerPG, writerCH, pubQueue, writerQueue, logger, baseTime); err != nil {
		return nil, fmt.Errorf("warmup: %w", err)
	}

	for _, spec := range specs {
		fmt.Fprintf(os.Stderr, "[ingest-bench] running scenario %s (%s: %d envelopes x %d rows)...\n", spec.name, spec.mode, spec.envelopes, spec.rowsPerEnvelope)
		metrics, state, err := runScenario(ctx, adminPG, writerPG, writerCH, rawCH, pubQueue, writerQueue, logger, spec, baseTime)
		if err != nil {
			return nil, fmt.Errorf("scenario %s: %w", spec.name, err)
		}
		report.Scenarios[spec.name] = metrics
		report.Outputs[spec.name] = state
		fmt.Fprintf(os.Stderr, "[ingest-bench]   %s: %.1f env/s, %.1f rows/s, elapsed=%.1fms, a2q_p50=%.1fms, a2q_p95=%.1fms, lag_peak=%d, errs=%d, deadlocks=%d, ch_q=%d, ch_parts=%d\n",
			spec.name, metrics.EnvelopesPerSec, metrics.RowsPerSec, metrics.ElapsedMs,
			metrics.AcceptedToQueryableMs.Median, metrics.AcceptedToQueryableMs.P95,
			metrics.PeakQueueLagMsgs, metrics.DeliveryErrors, metrics.Postgres.Deadlocks,
			metrics.ClickHouse.Queries, metrics.ClickHouse.PartsCreated)
	}

	return report, nil
}

func warmupPipeline(ctx context.Context, adminPG *pgxpool.Pool, writerPG *pgclient.Client, writerCH *chclient.Client, pubQ, writerQ *telemetry.Queue, logger *slog.Logger, baseTime time.Time) error {
	entities, err := seedScenarioEntities(ctx, adminPG, "warmup", 1, 1, baseTime)
	if err != nil {
		return err
	}
	env := buildEnvelope("warmup", 0, entities[0], "logs", 5, baseTime)
	if err := pubQ.Publish(ctx, env); err != nil {
		return err
	}
	wCtx, cancel := context.WithCancel(ctx)
	done := make(chan error, 1)
	go func() {
		done <- writerQ.RunWriter(wCtx, logger, ingestservice.NewWriter(writerPG, writerCH, logger))
	}()
	if err := waitStreamDrained(ctx, pubQ, 30*time.Second); err != nil {
		cancel()
		<-done
		return err
	}
	cancel()
	return <-done
}

type instrumentedDeliverer struct {
	inner             ingestservice.DeliveryService
	mu                sync.Mutex
	publishedAt       map[string]time.Time
	deliveredAt       map[string]time.Time
	deliverDurations  []float64
	seenCounts        map[string]int
	deliveryErrors    atomic.Int64
	redeliveries      atomic.Int64
	onDelivered       func()
}

func newInstrumentedDeliverer(inner ingestservice.DeliveryService) *instrumentedDeliverer {
	return &instrumentedDeliverer{
		inner:       inner,
		publishedAt: make(map[string]time.Time),
		deliveredAt: make(map[string]time.Time),
		seenCounts:  make(map[string]int),
	}
}

func (d *instrumentedDeliverer) recordPublished(id string, t time.Time) {
	d.mu.Lock()
	d.publishedAt[id] = t
	d.mu.Unlock()
}

func (d *instrumentedDeliverer) Deliver(ctx context.Context, e telemetry.Envelope) error {
	d.mu.Lock()
	d.seenCounts[e.ID]++
	if d.seenCounts[e.ID] > 1 {
		d.redeliveries.Add(1)
	}
	d.mu.Unlock()

	start := time.Now()
	err := d.inner.Deliver(ctx, e)
	durMs := float64(time.Since(start).Microseconds()) / 1000.0
	if err != nil {
		d.deliveryErrors.Add(1)
		return err
	}
	doneAt := time.Now()
	d.mu.Lock()
	d.deliverDurations = append(d.deliverDurations, durMs)
	if _, exists := d.deliveredAt[e.ID]; !exists {
		d.deliveredAt[e.ID] = doneAt
	}
	d.mu.Unlock()
	if d.onDelivered != nil {
		d.onDelivered()
	}
	return nil
}

func (d *instrumentedDeliverer) DeliverBatch(ctx context.Context, envelopes []telemetry.Envelope) ([]error, error) {
	bd, ok := d.inner.(interface {
		DeliverBatch(context.Context, []telemetry.Envelope) ([]error, error)
	})
	if !ok {
		perErr := make([]error, len(envelopes))
		for i, e := range envelopes {
			perErr[i] = d.Deliver(ctx, e)
		}
		return perErr, nil
	}

	d.mu.Lock()
	for _, e := range envelopes {
		d.seenCounts[e.ID]++
		if d.seenCounts[e.ID] > 1 {
			d.redeliveries.Add(1)
		}
	}
	d.mu.Unlock()

	start := time.Now()
	perErr, batchErr := bd.DeliverBatch(ctx, envelopes)
	durMs := float64(time.Since(start).Microseconds()) / 1000.0
	doneAt := time.Now()

	if batchErr != nil {
		d.deliveryErrors.Add(int64(len(envelopes)))
		return perErr, batchErr
	}

	d.mu.Lock()
	for i, e := range envelopes {
		if i < len(perErr) && perErr[i] != nil {
			d.deliveryErrors.Add(1)
			continue
		}
		d.deliverDurations = append(d.deliverDurations, durMs)
		if _, exists := d.deliveredAt[e.ID]; !exists {
			d.deliveredAt[e.ID] = doneAt
		}
	}
	d.mu.Unlock()
	if d.onDelivered != nil {
		d.onDelivered()
	}
	return perErr, nil
}

func runScenario(
	ctx context.Context,
	adminPG *pgxpool.Pool,
	writerPG *pgclient.Client,
	writerCH *chclient.Client,
	rawCH chdriver.Conn,
	pubQ *telemetry.Queue,
	writerQ *telemetry.Queue,
	logger *slog.Logger,
	spec scenarioSpec,
	baseTime time.Time,
) (*ScenarioMetrics, *ScenarioState, error) {
	entities, err := seedScenarioEntities(ctx, adminPG, spec.name, spec.orgs, spec.appsPerOrg, baseTime)
	if err != nil {
		return nil, nil, err
	}

	envelopes := make([]telemetry.Envelope, spec.envelopes)
	totalRows := 0
	for i := 0; i < spec.envelopes; i++ {
		ent := entities[i%len(entities)]
		sig := spec.signals[i%len(spec.signals)]
		rows := spec.rowsPerEnvelope
		if sig == "heartbeats" {
			rows = 1
		}
		envelopes[i] = buildEnvelope(spec.name, i, ent, sig, rows, baseTime)
		totalRows += rows
	}

	// Flush CH logs and snapshot PG + CH + Go process baselines right before measurement
	_ = rawCH.Exec(ctx, "SYSTEM FLUSH LOGS")
	var chMarkerTime time.Time
	if err := rawCH.QueryRow(ctx, "SELECT now64(6)").Scan(&chMarkerTime); err != nil {
		chMarkerTime = time.Now().UTC()
	}
	pgBefore, _ := snapshotPGStats(ctx, adminPG)

	runtime.GC()
	var memBefore runtime.MemStats
	runtime.ReadMemStats(&memBefore)
	var ruBefore syscall.Rusage
	_ = syscall.Getrusage(syscall.RUSAGE_SELF, &ruBefore)

	deliverer := newInstrumentedDeliverer(ingestservice.NewWriter(writerPG, writerCH, logger))

	var peakLag atomic.Uint64
	var peakAckPending atomic.Int64
	var peakHeap atomic.Uint64

	samplerCtx, stopSampler := context.WithCancel(ctx)
	var samplerWG sync.WaitGroup
	samplerWG.Add(1)
	go func() {
		defer samplerWG.Done()
		ticker := time.NewTicker(25 * time.Millisecond)
		defer ticker.Stop()
		for {
			select {
			case <-samplerCtx.Done():
				return
			case <-ticker.C:
				if info, err := pubQ.JS.StreamInfo(telemetry.Stream); err == nil {
					for {
						cur := peakLag.Load()
						if info.State.Msgs <= cur || peakLag.CompareAndSwap(cur, info.State.Msgs) {
							break
						}
					}
				}
				if cinfo, err := pubQ.JS.ConsumerInfo(telemetry.Stream, telemetry.Consumer); err == nil {
					for {
						cur := peakAckPending.Load()
						if int64(cinfo.NumAckPending) <= cur || peakAckPending.CompareAndSwap(cur, int64(cinfo.NumAckPending)) {
							break
						}
					}
				}
				var ms runtime.MemStats
				runtime.ReadMemStats(&ms)
				for {
					cur := peakHeap.Load()
					if ms.HeapInuse <= cur || peakHeap.CompareAndSwap(cur, ms.HeapInuse) {
						break
					}
				}
			}
		}
	}()

	var startTime time.Time
	var elapsed time.Duration

	if spec.mode == "drain" {
		// Pre-enqueue entire backlog before starting writer to measure pure writer drain throughput
		for _, env := range envelopes {
			if err := pubQ.Publish(ctx, env); err != nil {
				stopSampler()
				samplerWG.Wait()
				return nil, nil, fmt.Errorf("publish %s: %w", env.ID, err)
			}
			deliverer.recordPublished(env.ID, time.Now())
		}
		if info, err := pubQ.JS.StreamInfo(telemetry.Stream); err == nil {
			peakLag.Store(info.State.Msgs)
		}

		// Reset timestamps right at writer start so drain accepted-to-queryable measures time since writer started draining
		drainStart := time.Now()
		deliverer.mu.Lock()
		for _, env := range envelopes {
			deliverer.publishedAt[env.ID] = drainStart
		}
		deliverer.mu.Unlock()
		startTime = drainStart

		wCtx, cancelWriter := context.WithCancel(ctx)
		writerDone := make(chan error, 1)
		go func() {
			writerDone <- writerQ.RunWriter(wCtx, logger, deliverer)
		}()

		if err := waitStreamDrained(ctx, pubQ, 180*time.Second); err != nil {
			cancelWriter()
			<-writerDone
			stopSampler()
			samplerWG.Wait()
			return nil, nil, err
		}
		elapsed = time.Since(startTime)
		cancelWriter()
		if err := <-writerDone; err != nil {
			stopSampler()
			samplerWG.Wait()
			return nil, nil, fmt.Errorf("writer exited with error: %w", err)
		}
	} else {
		// Stream mode: writer already running while concurrent publishers stream at target pace
		wCtx, cancelWriter := context.WithCancel(ctx)
		writerDone := make(chan error, 1)
		go func() {
			writerDone <- writerQ.RunWriter(wCtx, logger, deliverer)
		}()
		// Brief settle so writer's pull subscription is active
		time.Sleep(50 * time.Millisecond)

		startTime = time.Now()
		pubCount := max(1, spec.publishers)
		jobs := make(chan telemetry.Envelope, len(envelopes))
		for _, env := range envelopes {
			jobs <- env
		}
		close(jobs)

		perEnvInterval := time.Duration(0)
		if spec.streamDuration > 0 && len(envelopes) > 0 {
			perEnvInterval = spec.streamDuration / time.Duration(len(envelopes)) * time.Duration(pubCount)
		}

		var pubErrMu sync.Mutex
		var pubErr error
		var pubWG sync.WaitGroup
		for p := 0; p < pubCount; p++ {
			pubWG.Add(1)
			go func(workerIdx int) {
				defer pubWG.Done()
				idx := 0
				for env := range jobs {
					if perEnvInterval > 0 && idx > 0 {
						target := startTime.Add(time.Duration(idx) * perEnvInterval)
						if sleep := time.Until(target); sleep > 0 {
							time.Sleep(sleep)
						}
					}
					idx++
					if err := pubQ.Publish(ctx, env); err != nil {
						pubErrMu.Lock()
						if pubErr == nil {
							pubErr = err
						}
						pubErrMu.Unlock()
						return
					}
					deliverer.recordPublished(env.ID, time.Now())
				}
			}(p)
		}
		pubWG.Wait()
		if pubErr != nil {
			cancelWriter()
			<-writerDone
			stopSampler()
			samplerWG.Wait()
			return nil, nil, fmt.Errorf("stream publish: %w", pubErr)
		}

		if err := waitStreamDrained(ctx, pubQ, 180*time.Second); err != nil {
			cancelWriter()
			<-writerDone
			stopSampler()
			samplerWG.Wait()
			return nil, nil, err
		}
		elapsed = time.Since(startTime)
		cancelWriter()
		if err := <-writerDone; err != nil {
			stopSampler()
			samplerWG.Wait()
			return nil, nil, fmt.Errorf("writer exited with error: %w", err)
		}
	}

	stopSampler()
	samplerWG.Wait()

	var ruAfter syscall.Rusage
	_ = syscall.Getrusage(syscall.RUSAGE_SELF, &ruAfter)
	var memAfter runtime.MemStats
	runtime.ReadMemStats(&memAfter)

	pgAfter, _ := snapshotPGStats(ctx, adminPG)
	_ = rawCH.Exec(ctx, "SYSTEM FLUSH LOGS")
	chStats, _ := collectCHQueryStats(ctx, rawCH, chMarkerTime)
	if partsCreated, err := countCHNewParts(ctx, rawCH, chMarkerTime); err == nil {
		chStats.PartsCreated = partsCreated
	}

	a2qSamples := make([]float64, 0, len(envelopes))
	deliverer.mu.Lock()
	for _, env := range envelopes {
		if pubT, ok1 := deliverer.publishedAt[env.ID]; ok1 {
			if delT, ok2 := deliverer.deliveredAt[env.ID]; ok2 {
				ms := float64(delT.Sub(pubT).Microseconds()) / 1000.0
				if ms < 0 {
					ms = 0
				}
				a2qSamples = append(a2qSamples, ms)
			}
		}
	}
	deliverDurSamples := slices.Clone(deliverer.deliverDurations)
	deliverer.mu.Unlock()

	elapsedSec := elapsed.Seconds()
	if elapsedSec <= 0 {
		elapsedSec = 1e-6
	}

	metrics := &ScenarioMetrics{
		Mode:                  spec.mode,
		Envelopes:             spec.envelopes,
		Rows:                  totalRows,
		ElapsedMs:             round1(float64(elapsed.Microseconds()) / 1000.0),
		EnvelopesPerSec:       round1(float64(spec.envelopes) / elapsedSec),
		RowsPerSec:            round1(float64(totalRows) / elapsedSec),
		AcceptedToQueryableMs: computeStats(a2qSamples),
		DeliverDurationMs:     computeStats(deliverDurSamples),
		PeakQueueLagMsgs:      peakLag.Load(),
		PeakAckPending:        int(peakAckPending.Load()),
		DeliveryErrors:        deliverer.deliveryErrors.Load(),
		Redeliveries:          deliverer.redeliveries.Load(),
		ClickHouse:            chStats,
		Postgres: PostgresStats{
			XactCommit:   pgAfter.XactCommit - pgBefore.XactCommit,
			XactRollback: pgAfter.XactRollback - pgBefore.XactRollback,
			Deadlocks:    pgAfter.Deadlocks - pgBefore.Deadlocks,
			TupInserted:  pgAfter.TupInserted - pgBefore.TupInserted,
			TupUpdated:   pgAfter.TupUpdated - pgBefore.TupUpdated,
			BlksRead:     pgAfter.BlksRead - pgBefore.BlksRead,
			BlksHit:      pgAfter.BlksHit - pgBefore.BlksHit,
		},
		Writer: WriterProcessStats{
			CPUUserMs:          round1(timevalDiffMs(ruAfter.Utime, ruBefore.Utime)),
			CPUSysMs:           round1(timevalDiffMs(ruAfter.Stime, ruBefore.Stime)),
			AllocBytes:         memAfter.TotalAlloc - memBefore.TotalAlloc,
			PeakHeapInuseBytes: max(peakHeap.Load(), memAfter.HeapInuse),
			NumGC:              memAfter.NumGC - memBefore.NumGC,
		},
	}

	state, err := collectExactState(ctx, adminPG, rawCH, pubQ, entities)
	if err != nil {
		return nil, nil, fmt.Errorf("collect exact state: %w", err)
	}

	return metrics, state, nil
}

func seedScenarioEntities(ctx context.Context, pool *pgxpool.Pool, prefix string, orgCount, appsPerOrg int, baseTime time.Time) ([]seededEntity, error) {
	periodStart := baseTime.Add(-time.Hour)
	periodEnd := baseTime.Add(30 * 24 * time.Hour)
	entities := make([]seededEntity, 0, orgCount*appsPerOrg)
	for o := 0; o < orgCount; o++ {
		orgID := fmt.Sprintf("org_%s_%02d", prefix, o)
		usageID := fmt.Sprintf("orgu_%s_%02d", prefix, o)
		if _, err := pool.Exec(ctx, `
			INSERT INTO organization (id, name, slug, billing_plan, billing_status, created_at, updated_at)
			VALUES ($1, $2, $3, 'pro'::billing_plan, 'active'::billing_status, $4, $4)
		`, orgID, "Bench Org "+orgID, "bench-"+orgID, baseTime); err != nil {
			return nil, fmt.Errorf("insert org %s: %w", orgID, err)
		}
		if _, err := pool.Exec(ctx, `
			INSERT INTO organization_usage (
				id, organization_id, logs_retention_days, traces_retention_days, metrics_retention_days,
				current_period_start, current_period_end, ingest_limit_bytes, ingest_overage_enabled
			) VALUES ($1, $2, 30, 30, 30, $3, $4, $5, false)
		`, usageID, orgID, periodStart, periodEnd, int64(1<<40)); err != nil {
			return nil, fmt.Errorf("insert usage %s: %w", orgID, err)
		}
		for a := 0; a < appsPerOrg; a++ {
			appID := fmt.Sprintf("app_%s_%02d_%02d", prefix, o, a)
			keyID := fmt.Sprintf("ingk_%s_%02d_%02d", prefix, o, a)
			keyVal := fmt.Sprintf("ing_bench_%s_%02d_%02d", prefix, o, a)
			monID := fmt.Sprintf("hbmon_%s_%02d_%02d", prefix, o, a)
			monTok := fmt.Sprintf("hb_bench_%s_%02d_%02d", prefix, o, a)
			if _, err := pool.Exec(ctx, `
				INSERT INTO app (id, organization_id, name, created_at, updated_at)
				VALUES ($1, $2, $3, $4, $4)
			`, appID, orgID, "Bench App "+appID, baseTime); err != nil {
				return nil, fmt.Errorf("insert app %s: %w", appID, err)
			}
			if _, err := pool.Exec(ctx, `
				INSERT INTO ingestion_key (id, app_id, name, key, created_at)
				VALUES ($1, $2, 'Bench key', $3, $4)
			`, keyID, appID, keyVal, baseTime); err != nil {
				return nil, fmt.Errorf("insert ingestion key %s: %w", keyID, err)
			}
			if _, err := pool.Exec(ctx, `
				INSERT INTO heartbeat_monitor (id, app_id, name, token, expected_every_seconds, grace_seconds, last_check_in_at, status, created_at, updated_at)
				VALUES ($1, $2, $3, $4, 60, 30, $5, 'healthy'::heartbeat_monitor_status, $5, $5)
			`, monID, appID, "Bench HB "+monID, monTok, baseTime); err != nil {
				return nil, fmt.Errorf("insert heartbeat monitor %s: %w", monID, err)
			}
			entities = append(entities, seededEntity{
				orgID:          orgID,
				appID:          appID,
				ingestionKeyID: keyID,
				monitorID:      monID,
				periodStart:    periodStart,
			})
		}
	}
	return entities, nil
}

func buildEnvelope(scenario string, idx int, ent seededEntity, signal string, rowCount int, baseTime time.Time) telemetry.Envelope {
	id := fmt.Sprintf("rcpt_%s_%05d", scenario, idx)
	receivedAt := baseTime.Add(time.Duration(idx) * time.Millisecond)
	meta := models.MessageMeta{
		ID:             id,
		Version:        "2",
		Signal:         signal,
		AppID:          ent.appID,
		IngestionKeyID: ent.ingestionKeyID,
		RetentionDays:  30,
		ReceivedAt:     receivedAt,
	}
	env := telemetry.Envelope{
		Version:        telemetry.Version,
		ID:             id,
		OrganizationID: ent.orgID,
		AppID:          ent.appID,
		Signal:         signal,
		AcceptedBytes:  int64(rowCount * 256),
		PeriodStart:    ent.periodStart,
		ReceivedAt:     receivedAt,
	}

	switch signal {
	case "logs":
		recs := make([]models.LogRecord, rowCount)
		for r := 0; r < rowCount; r++ {
			ts := receivedAt.Add(-time.Duration(r%1000) * time.Millisecond)
			recs[r] = models.LogRecord{
				Timestamp:             ts,
				ObservedTimestamp:     ts,
				SeverityNumber:        9,
				SeverityText:          "INFO",
				Body:                  fmt.Sprintf("bench log scenario=%s env=%d rec=%d", scenario, idx, r),
				TraceID:               fmt.Sprintf("%016x%016x", idx+1, r+1),
				SpanID:                fmt.Sprintf("%016x", r+1),
				TraceFlags:            1,
				ResourceAttributes:    map[string]string{"service.name": "checkout", "host.name": "node-1"},
				ScopeName:             "orvo.bench",
				ScopeVersion:          "1.0.0",
				LogAttributes:         map[string]string{"http.method": "POST", "route": "/api/orders"},
				ServiceName:           "checkout",
				DeploymentEnvironment: "production",
			}
		}
		env.Logs = &models.LogsMessage{MessageMeta: meta, Records: recs}
	case "traces":
		spans := make([]models.Span, rowCount)
		for r := 0; r < rowCount; r++ {
			st := receivedAt.Add(-time.Duration(r%1000) * time.Millisecond)
			spans[r] = models.Span{
				TraceID:               fmt.Sprintf("%016x%016x", idx+1, (r/4)+1),
				SpanID:                fmt.Sprintf("%016x", r+1),
				Name:                  "POST /api/orders",
				Kind:                  2, // SERVER -> feeds trace_metrics_1m_mv
				StartTime:             st,
				EndTime:               st.Add(5 * time.Millisecond),
				DurationNs:            int64(5_000_000 + (r%100)*1000),
				StatusCode:            uint8(1 + (r%10)/9), // occasional error status_code=2
				ResourceAttributes:    map[string]string{"service.name": "checkout"},
				SpanAttributes:        map[string]string{"http.status_code": "200"},
				ScopeName:             "orvo.bench",
				ScopeVersion:          "1.0.0",
				ServiceName:           "checkout",
				DeploymentEnvironment: "production",
			}
		}
		env.Traces = &models.TracesMessage{MessageMeta: meta, Spans: spans}
	case "metrics":
		pts := make([]models.MetricPoint, rowCount)
		for r := 0; r < rowCount; r++ {
			ts := receivedAt.Add(-time.Duration(r%1000) * time.Millisecond)
			val := float64(r%100) + 0.5
			pts[r] = models.MetricPoint{
				MetricName:             fmt.Sprintf("http.server.duration.%d", r%5),
				MetricType:             "gauge",
				MetricUnit:             "ms",
				Description:            "Request duration",
				ServiceName:            "checkout",
				DeploymentEnvironment:  "production",
				ResourceAttributes:     map[string]string{"service.name": "checkout", "host.id": "host-1"},
				ScopeName:              "orvo.bench",
				ScopeVersion:           "1.0.0",
				Attributes:             map[string]string{"route": "/api/orders"},
				StartTime:              ts,
				Time:                   ts,
				ValueDouble:            &val,
				AggregationTemporality: "unspecified",
			}
		}
		env.Metrics = &models.MetricsMessage{MessageMeta: meta, Points: pts}
	case "heartbeats":
		env.AcceptedBytes = 0
		env.OrganizationID = ""
		env.PeriodStart = time.Time{}
		env.Heartbeat = &models.HeartbeatCheckIn{
			ID:                 id,
			AppID:              ent.appID,
			HeartbeatMonitorID: ent.monitorID,
			CheckedInAt:        receivedAt,
		}
	}
	return env
}

func waitStreamDrained(ctx context.Context, q *telemetry.Queue, timeout time.Duration) error {
	deadline := time.Now().Add(timeout)
	for time.Now().Before(deadline) {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		sInfo, err1 := q.JS.StreamInfo(telemetry.Stream)
		cInfo, err2 := q.JS.ConsumerInfo(telemetry.Stream, telemetry.Consumer)
		if err1 == nil && err2 == nil && sInfo.State.Msgs == 0 && cInfo.NumAckPending == 0 {
			return nil
		}
		time.Sleep(10 * time.Millisecond)
	}
	sInfo, _ := q.JS.StreamInfo(telemetry.Stream)
	cInfo, _ := q.JS.ConsumerInfo(telemetry.Stream, telemetry.Consumer)
	return fmt.Errorf("stream did not drain within %s (msgs=%v ackPending=%v)", timeout, sInfo.State.Msgs, cInfo.NumAckPending)
}

func snapshotPGStats(ctx context.Context, pool *pgxpool.Pool) (PostgresStats, error) {
	var s PostgresStats
	err := pool.QueryRow(ctx, `
		SELECT xact_commit, xact_rollback, deadlocks, tup_inserted, tup_updated, blks_read, blks_hit
		FROM pg_stat_database
		WHERE datname = current_database()
	`).Scan(&s.XactCommit, &s.XactRollback, &s.Deadlocks, &s.TupInserted, &s.TupUpdated, &s.BlksRead, &s.BlksHit)
	return s, err
}

func countCHNewParts(ctx context.Context, rawCH chdriver.Conn, since time.Time) (uint64, error) {
	var count uint64
	err := rawCH.QueryRow(ctx, `
		SELECT count()
		FROM system.part_log
		WHERE event_type = 'NewPart'
		  AND database = 'orvo_ingest_bench'
		  AND table IN ('logs_raw', 'traces_raw', 'metrics_raw', 'heartbeat_checkins')
		  AND event_time_microseconds >= ?
	`, since).Scan(&count)
	return count, err
}

func collectCHQueryStats(ctx context.Context, rawCH chdriver.Conn, since time.Time) (ClickHouseStats, error) {
	var s ClickHouseStats
	var cpuMicros uint64
	err := rawCH.QueryRow(ctx, `
		SELECT
			count(),
			countIf(query_kind = 'Select'),
			countIf(query_kind = 'Insert'),
			sum(read_rows),
			sum(read_bytes),
			sum(written_rows),
			sum(written_bytes),
			max(memory_usage),
			sum(ProfileEvents['OSCPUVirtualTimeMicroseconds'])
		FROM system.query_log
		WHERE type = 'QueryFinish'
		  AND current_database = 'orvo_ingest_bench'
		  AND event_time_microseconds >= ?
		  AND query NOT LIKE '%system.%'
		  AND query != 'SELECT 1'
	`, since).Scan(
		&s.Queries, &s.SelectQueries, &s.InsertQueries,
		&s.ReadRows, &s.ReadBytes, &s.WrittenRows, &s.WrittenBytes,
		&s.PeakMemoryBytes, &cpuMicros,
	)
	s.CPUMs = round1(float64(cpuMicros) / 1000.0)
	return s, err
}

func collectExactState(ctx context.Context, pool *pgxpool.Pool, rawCH chdriver.Conn, q *telemetry.Queue, entities []seededEntity) (*ScenarioState, error) {
	appIDs := make([]string, 0, len(entities))
	orgIDSet := make(map[string]struct{})
	for _, e := range entities {
		appIDs = append(appIDs, e.appID)
		orgIDSet[e.orgID] = struct{}{}
	}
	sort.Strings(appIDs)
	orgIDs := make([]string, 0, len(orgIDSet))
	for id := range orgIDSet {
		orgIDs = append(orgIDs, id)
	}
	sort.Strings(orgIDs)

	state := &ScenarioState{
		Tables:       make(map[string]TableState, 4),
		OrgUsage:     make(map[string]OrgUsageState, len(orgIDs)),
		AppFirstSeen: make(map[string]AppFirstSeenState, len(appIDs)),
		Receipts:     ReceiptSummary{BySignalAndState: make(map[string]int64)},
	}

	for _, table := range []string{"logs_raw", "traces_raw", "metrics_raw", "heartbeat_checkins"} {
		rows, err := rawCH.Query(ctx, "SELECT app_id, id FROM "+table+" WHERE app_id IN (?) ORDER BY app_id, id", appIDs)
		if err != nil {
			return nil, fmt.Errorf("query %s: %w", table, err)
		}
		perApp := make(map[string]uint64)
		h := sha256.New()
		var total uint64
		for rows.Next() {
			var appID, id string
			if err := rows.Scan(&appID, &id); err != nil {
				rows.Close()
				return nil, err
			}
			perApp[appID]++
			total++
			h.Write([]byte(appID))
			h.Write([]byte{0})
			h.Write([]byte(id))
			h.Write([]byte{'\n'})
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			return nil, err
		}
		rows.Close()
		state.Tables[table] = TableState{
			TotalRows:    total,
			PerAppCounts: perApp,
			IDDigest:     hex.EncodeToString(h.Sum(nil)),
		}
	}

	if err := rawCH.QueryRow(ctx, "SELECT coalesce(sum(request_count), 0) FROM trace_metrics_1m WHERE app_id IN (?)", appIDs).Scan(&state.TraceMetrics1mCount); err != nil {
		return nil, fmt.Errorf("query trace_metrics_1m: %w", err)
	}

	pgRows, err := pool.Query(ctx, `
		SELECT organization_id, logs_ingested_bytes, traces_ingested_bytes, metrics_ingested_bytes
		FROM organization_usage
		WHERE organization_id = ANY($1::text[])
		ORDER BY organization_id
	`, orgIDs)
	if err != nil {
		return nil, err
	}
	for pgRows.Next() {
		var orgID string
		var u OrgUsageState
		if err := pgRows.Scan(&orgID, &u.LogsBytes, &u.TracesBytes, &u.MetricsBytes); err != nil {
			pgRows.Close()
			return nil, err
		}
		state.OrgUsage[orgID] = u
	}
	pgRows.Close()

	appRows, err := pool.Query(ctx, `
		SELECT id, logs_first_received_at IS NOT NULL, traces_first_received_at IS NOT NULL,
		       metrics_first_received_at IS NOT NULL, heartbeats_first_received_at IS NOT NULL
		FROM app
		WHERE id = ANY($1::text[])
		ORDER BY id
	`, appIDs)
	if err != nil {
		return nil, err
	}
	for appRows.Next() {
		var id string
		var fs AppFirstSeenState
		if err := appRows.Scan(&id, &fs.Logs, &fs.Traces, &fs.Metrics, &fs.Heartbeats); err != nil {
			appRows.Close()
			return nil, err
		}
		state.AppFirstSeen[id] = fs
	}
	appRows.Close()

	rcptRows, err := pool.Query(ctx, `
		SELECT signal, accounting_state, count(*), count(delivered_at), coalesce(sum(accepted_bytes), 0)
		FROM telemetry_delivery_receipt
		WHERE app_id = ANY($1::text[])
		GROUP BY signal, accounting_state
		ORDER BY signal, accounting_state
	`, appIDs)
	if err != nil {
		return nil, err
	}
	for rcptRows.Next() {
		var sig, st string
		var cnt, delCnt, bytesSum int64
		if err := rcptRows.Scan(&sig, &st, &cnt, &delCnt, &bytesSum); err != nil {
			rcptRows.Close()
			return nil, err
		}
		state.Receipts.Total += cnt
		state.Receipts.Delivered += delCnt
		state.Receipts.Pending += cnt - delCnt
		state.Receipts.TotalAcceptedBytes += bytesSum
		state.Receipts.BySignalAndState[sig+":"+st] = cnt
	}
	rcptRows.Close()

	sInfo, err := q.JS.StreamInfo(telemetry.Stream)
	if err != nil {
		return nil, err
	}
	cInfo, err := q.JS.ConsumerInfo(telemetry.Stream, telemetry.Consumer)
	if err != nil {
		return nil, err
	}
	state.FinalStreamMsgs = sInfo.State.Msgs
	state.FinalAckPending = cInfo.NumAckPending
	return state, nil
}

func computeStats(values []float64) *LatencyStats {
	if len(values) == 0 {
		return &LatencyStats{}
	}
	sorted := slices.Clone(values)
	sort.Float64s(sorted)
	sum := 0.0
	for _, v := range sorted {
		sum += v
	}
	pick := func(q float64) float64 {
		idx := int(math.Floor(q * float64(len(sorted))))
		if idx >= len(sorted) {
			idx = len(sorted) - 1
		}
		return sorted[idx]
	}
	return &LatencyStats{
		N:      len(sorted),
		Mean:   round1(sum / float64(len(sorted))),
		Median: round1(pick(0.5)),
		P95:    round1(pick(0.95)),
		Min:    round1(sorted[0]),
		Max:    round1(sorted[len(sorted)-1]),
	}
}

func round1(v float64) float64 {
	return math.Round(v*10) / 10
}

func timevalDiffMs(a, b syscall.Timeval) float64 {
	sec := float64(a.Sec - b.Sec)
	usec := float64(a.Usec - b.Usec)
	return sec*1000.0 + usec/1000.0
}

func findRepoRoot() (string, error) {
	_, file, _, ok := runtime.Caller(0)
	if !ok {
		return "", errors.New("cannot resolve caller path")
	}
	return filepath.Clean(filepath.Join(filepath.Dir(file), "..", "..", "..", "..")), nil
}

func applyPostgresMigrations(ctx context.Context, pool *pgxpool.Pool, root string) error {
	for _, dir := range []string{
		filepath.Join(root, "packages/db/drizzle"),
		filepath.Join(root, "apps/ingest/internal/infra/postgres/sqlc/schema"),
	} {
		stmts, err := readMigrationStatements(dir, "--> statement-breakpoint")
		if err != nil {
			return err
		}
		for _, stmt := range stmts {
			if _, err := pool.Exec(ctx, stmt); err != nil {
				return fmt.Errorf("apply pg migration: %w", err)
			}
		}
	}
	return nil
}

func applyClickhouseMigrations(ctx context.Context, conn chdriver.Conn, root string) error {
	stmts, err := readMigrationStatements(filepath.Join(root, "packages/clickhouse/migrations"), "-- statement-breakpoint")
	if err != nil {
		return err
	}
	for _, stmt := range stmts {
		if err := conn.Exec(ctx, stmt); err != nil {
			return fmt.Errorf("apply ch migration: %w", err)
		}
	}
	return nil
}

func readMigrationStatements(dir, sep string) ([]string, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	var names []string
	for _, e := range entries {
		if !e.IsDir() && strings.HasSuffix(e.Name(), ".sql") {
			names = append(names, e.Name())
		}
	}
	slices.Sort(names)
	var stmts []string
	for _, name := range names {
		data, err := os.ReadFile(filepath.Join(dir, name))
		if err != nil {
			return nil, err
		}
		for _, part := range strings.Split(string(data), sep) {
			s := strings.TrimSpace(part)
			if s != "" {
				stmts = append(stmts, s)
			}
		}
	}
	return stmts, nil
}
