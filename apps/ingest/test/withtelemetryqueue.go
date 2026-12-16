package test

import (
	"context"
	"encoding/json"
	"net"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/orvo-sh/orvo/apps/ingest/internal/telemetry"
	"github.com/testcontainers/testcontainers-go"
	"github.com/testcontainers/testcontainers-go/wait"
)

func WithTelemetryQueue(t *testing.T, fn func(*telemetry.Queue, testcontainers.Container, telemetry.QueueConfig)) {
	t.Helper()
	ctx := context.Background()
	path := filepath.Join(t.TempDir(), "nats.conf")
	if err := os.WriteFile(path, []byte("listen: 0.0.0.0:4222\nmax_payload: 16777216\njetstream {\n store_dir: /data\n sync_interval: always\n max_file_store: 2GB\n max_memory_store: 64MB\n}\n"), 0600); err != nil {
		t.Fatal(err)
	}
	c, err := testcontainers.GenericContainer(ctx, testcontainers.GenericContainerRequest{ContainerRequest: testcontainers.ContainerRequest{Image: "nats:2.12.15-alpine", ExposedPorts: []string{"127.0.0.1:" + freePort(t) + ":4222/tcp"}, Cmd: []string{"-c", "/etc/nats/nats.conf"}, Files: []testcontainers.ContainerFile{{HostFilePath: path, ContainerFilePath: "/etc/nats/nats.conf", FileMode: 0644}}, WaitingFor: wait.ForLog("Server is ready").WithStartupTimeout(30 * time.Second)}, Started: true})
	if err != nil {
		t.Fatal(err)
	}
	defer c.Terminate(ctx)
	host, err := c.Host(ctx)
	if err != nil {
		t.Fatal(err)
	}
	port, err := c.MappedPort(ctx, "4222")
	if err != nil {
		t.Fatal(err)
	}
	cfg := telemetry.QueueConfig{URL: "nats://" + net.JoinHostPort(host, port.Port())}
	q, err := telemetry.Connect(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer q.Close()
	data, err := os.ReadFile(filepath.Join(repoRoot(t), "apps/ingest/config/telemetry.local.json"))
	if err != nil {
		t.Fatal(err)
	}
	var config telemetry.ProvisionConfig
	if err := json.Unmarshal(data, &config); err != nil {
		t.Fatal(err)
	}
	if err = q.Provision(ctx, config); err != nil {
		t.Fatal(err)
	}
	fn(q, c, cfg)
}
