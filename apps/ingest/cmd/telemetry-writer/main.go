package main

import (
	"context"
	ingestruntime "github.com/orvo-sh/orvo/apps/ingest/runtime"
	"log"
	"os/signal"
	"syscall"
)

func main() {
	if ingestruntime.Healthcheck("4319") {
		return
	}
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	if err := ingestruntime.RunWriter(ctx, ingestruntime.WriterConfigFromEnv()); err != nil {
		log.Fatal(err)
	}
}
