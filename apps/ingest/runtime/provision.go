package runtime

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"strconv"
	"time"

	"github.com/orvo-sh/orvo/apps/ingest/internal/telemetry"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/env"
)

func postgresMaxConnsFromEnv() int32 {
	value, err := strconv.ParseInt(env.GetString("POSTGRES_MAX_CONNS", "4"), 10, 32)
	if err != nil || value < 1 {
		panic("POSTGRES_MAX_CONNS must be a positive 32-bit integer")
	}
	return int32(value)
}

// RunProvision is an explicit migration, not part of API/writer startup. It
// needs broker credentials and a config file only; PostgreSQL/CH are unrelated.
func RunProvision(ctx context.Context, path string) error {
	file, err := os.Open(path)
	if err != nil {
		return fmt.Errorf("open queue provisioning config: %w", err)
	}
	defer file.Close()
	decoder := json.NewDecoder(file)
	decoder.DisallowUnknownFields()
	var config telemetry.ProvisionConfig
	if err := decoder.Decode(&config); err != nil {
		return fmt.Errorf("decode queue provisioning config: %w", err)
	}
	migration, done := context.WithTimeout(ctx, 60*time.Second)
	defer done()
	queue, err := telemetry.Connect(migration, queueConfigFromEnv())
	if err != nil {
		return err
	}
	defer queue.Close()
	return queue.Provision(migration, config)
}
