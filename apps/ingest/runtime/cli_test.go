package runtime_test

import (
	"context"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/orvo-sh/orvo/apps/ingest/internal/infra/postgres"

	"github.com/orvo-sh/orvo/apps/ingest/internal/telemetry"
	"github.com/orvo-sh/orvo/apps/ingest/test"
	"github.com/testcontainers/testcontainers-go"
)

// Exercise the real CLI entry points: probes may run without any PostgreSQL,
// ClickHouse, NATS, or exporter environment, and must ignore non-loopback hosts.
func TestServiceCommands(t *testing.T) {
	root, err := filepath.Abs("..")
	if err != nil {
		t.Fatal(err)
	}
	bin := t.TempDir()
	build := exec.Command("go", "build", "-o", bin+"/", "./cmd/ingest", "./cmd/telemetry-writer")
	build.Dir = root
	if out, err := build.CombinedOutput(); err != nil {
		t.Fatalf("build service commands: %v: %s", err, out)
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/ready" {
			t.Errorf("unexpected probe path %s", r.URL.Path)
		}
		w.WriteHeader(200)
	}))
	defer server.Close()
	_, port, err := net.SplitHostPort(server.Listener.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	for _, service := range []string{"ingest", "telemetry-writer"} {
		t.Run(service+" healthcheck", func(t *testing.T) {
			command := exec.Command(filepath.Join(bin, service), "healthcheck")
			command.Env = []string{"INGEST_HTTP_PORT=" + port, "INGEST_HTTP_HOST=192.0.2.1", "WRITER_HTTP_ADDR=192.0.2.2:" + port}
			if out, err := command.CombinedOutput(); err != nil {
				t.Fatalf("independent loopback probe: %v: %s", err, out)
			}
		})
	}
	t.Run("provision needs no ingestion or database service", func(t *testing.T) {
		test.WithTelemetryQueue(t, func(q *telemetry.Queue, _ testcontainers.Container, cfg telemetry.QueueConfig) {
			data, err := os.ReadFile(filepath.Join(root, "config/telemetry.local.json"))
			if err != nil {
				t.Fatal(err)
			}
			var config telemetry.ProvisionConfig
			if err := json.Unmarshal(data, &config); err != nil {
				t.Fatal(err)
			}
			config.Stream.MaxBytes = 2 * 1024 * 1024
			config.Stream.MaxMsgs = 73
			config.Consumer.MaxAckPending = 2
			path := filepath.Join(t.TempDir(), "queue.json")
			data, err = json.Marshal(config)
			if err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(path, data, 0600); err != nil {
				t.Fatal(err)
			}
			// Existing accepted work must survive repeated provisioning and sizing.
			if _, err := q.JS.Publish(telemetry.Subject, []byte("pending accepted work")); err != nil {
				t.Fatal(err)
			}
			for range 2 {
				command := exec.Command(filepath.Join(bin, "telemetry-writer"), "provision", path)
				command.Env = []string{"NATS_URL=" + cfg.URL, "NATS_USER=" + cfg.User, "NATS_PASSWORD=" + cfg.Password}
				if out, err := command.CombinedOutput(); err != nil {
					t.Fatalf("queue migration without DB/ingest: %v: %s", err, out)
				}
			}
			if err := q.CheckDependencies(context.Background()); err != nil {
				t.Fatal(err)
			}
			info, err := q.JS.StreamInfo(telemetry.Stream)
			if err != nil {
				t.Fatal(err)
			}
			consumer, err := q.JS.ConsumerInfo(telemetry.Stream, telemetry.Consumer)
			if err != nil {
				t.Fatal(err)
			}
			if info.State.Msgs != 1 || info.Config.MaxMsgs != 73 || info.Config.MaxBytes != config.Stream.MaxBytes || consumer.Config.MaxAckPending != 2 {
				t.Fatal("provisioning lost work or did not apply infra sizing")
			}
			// Merely starting/checking a service cannot reset infrastructure values.
			if err := q.CheckDependencies(context.Background()); err != nil {
				t.Fatal(err)
			}
			// Refuse a reduction that would evict that pending message.
			config.Stream.MaxBytes = 1
			if err := q.Provision(context.Background(), config); err == nil {
				t.Fatal("unsafe capacity reduction accepted")
			}
			unchanged, err := q.JS.StreamInfo(telemetry.Stream)
			if err != nil || unchanged.State.Msgs != 1 || unchanged.Config.MaxMsgs != 73 {
				t.Fatalf("accepted work/settings changed: %v", err)
			}
		})
	})
}

// Replica growth must not silently exceed the configured database connection
// budget: excess work waits for a connection instead of opening a third one.
func TestPostgresPoolBackpressure(t *testing.T) {
	test.WithPostgresDB(t, func(existing *postgres.Client) {
		client, err := postgres.New(context.Background(), postgres.Config{
			URL: existing.Pool().Config().ConnString(), MaxConns: 2,
		})
		if err != nil {
			t.Fatal(err)
		}
		defer client.Close()
		var held []*pgxpool.Conn
		defer func() {
			for _, connection := range held {
				connection.Release()
			}
		}()
		for range 2 {
			connection, err := client.Pool().Acquire(context.Background())
			if err != nil {
				t.Fatal(err)
			}
			held = append(held, connection)
		}
		blocked, cancel := context.WithTimeout(context.Background(), 100*time.Millisecond)
		defer cancel()
		connection, err := client.Pool().Acquire(blocked)
		if connection != nil {
			connection.Release()
		}
		if !errors.Is(err, context.DeadlineExceeded) {
			t.Fatalf("pool exceeded two-connection budget: %v", err)
		}
		held[0].Release()
		held = held[1:]
		available, cancelAvailable := context.WithTimeout(context.Background(), time.Second)
		defer cancelAvailable()
		connection, err = client.Pool().Acquire(available)
		if err != nil {
			t.Fatal(err)
		}
		connection.Release()
	})
}
