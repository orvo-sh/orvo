---
title: Go
seoTitle: OpenTelemetry for Go applications and workers
description: Configure Go OTLP traces, metrics, and slog logs in a standalone worker, with W3C context propagation and clean shutdown.
updated: 2027-01-01
order: 3
---

# OpenTelemetry for Go

The OpenTelemetry Go SDK works in a worker, CLI, or HTTP service. Configure a shared resource for traces, metrics, and structured logs, then pass the active Go context through the work you want to observe.

<!-- otel:framework-links -->

## Install and configure

Use a current Go release (1.26 or newer). If you already have a Go module, skip `go mod init`.

<!-- otel:go-install -->

<!-- otel:otlp-env -->

## Initialize the providers

Save as `telemetry.go`. The three exporters use OTLP HTTP. `resource.Default()` reads service and resource attributes from the environment.

<!-- otel:go-sdk -->

## Run a framework-free worker

Save as `main.go`.

```go
package main

import (
    "context"
    "log"
    "time"

    "go.opentelemetry.io/contrib/bridges/otelslog"
    "go.opentelemetry.io/otel"
)

func main() {
    if err := run(); err != nil {
        log.Fatal(err)
    }
}

func run() error {
    ctx := context.Background()
    shutdown, err := startTelemetry(ctx)
    if err != nil {
        return err
    }
    defer func() {
        if err := shutdown(); err != nil {
            log.Print(err)
        }
    }()

    jobs, err := otel.Meter("jobs").Int64Counter("jobs.completed")
    if err != nil {
        return err
    }

    ctx, span := otel.Tracer("jobs").Start(ctx, "jobs.reconcile")
    defer span.End()

    time.Sleep(50 * time.Millisecond)
    jobs.Add(ctx, 1)
    otelslog.NewLogger("jobs").InfoContext(ctx, "Reconciliation completed")
    return nil
}
```

Run `go run .`. This process sends its final batches before returning.

<!-- otel:verify-traces -->

Open `jobs.reconcile`, check for `jobs.completed` in **Metrics**, and open the reconciliation message in **Logs**. Its trace link depends on passing the span's context to `InfoContext`.

## Instrument an existing program

- For a custom listener, choose the [standard library HTTP guide](/docs/opentelemetry/go/net-http). For jobs consumed from a queue, extract the message's trace headers with the configured propagator and start a consumer span.
- Pass `ctx` to database and HTTP calls. Use the appropriate driver instrumentation or a custom span around work that has no instrumentor.
- Call shutdown on a fresh context after finishing work. A canceled request or signal context can cancel the final export.
- Use explicit-bucket histograms and stable service names. See [OpenTelemetry Go instrumentation](https://opentelemetry.io/docs/languages/go/instrumentation/) and the [Collector guide](/docs/opentelemetry/collector).
