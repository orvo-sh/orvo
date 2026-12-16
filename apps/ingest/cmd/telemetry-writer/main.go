package main

import (
	"context"
	ingestruntime "github.com/orvo-sh/orvo/apps/ingest/runtime"
	"log"
	"os"
	"os/signal"
	"syscall"
)

func main() {
	if ingestruntime.Healthcheck("telemetry-writer") {
		return
	}
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	if len(os.Args) == 3 && os.Args[1] == "provision" {
		if err := ingestruntime.RunProvision(ctx, os.Args[2]); err != nil {
			log.Fatal(err)
		}
		return
	}
	if len(os.Args) != 1 {
		log.Fatal("usage: telemetry-writer [healthcheck | provision <config.json>]")
	}
	if err := ingestruntime.RunWriter(ctx, ingestruntime.WriterConfigFromEnv()); err != nil {
		log.Fatal(err)
	}
}
