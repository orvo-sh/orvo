---
title: Go
seoTitle: OpenTelemetry Go setup guide
description: Export Go traces, metrics, and slog logs to Orvo over OTLP HTTP with context propagation and clean shutdown.
updated: 2026-12-31
order: 3
previous: opentelemetry/nodejs
next: opentelemetry/python
---

# Go

Instrument Go services using the official OpenTelemetry Go SDK (`otlptracehttp`, `otlpmetrichttp`, `otlploghttp`) and the `otelslog` bridge for trace-correlated structured logging.

## Install packages

```bash
go get \
  go.opentelemetry.io/otel \
  go.opentelemetry.io/otel/sdk \
  go.opentelemetry.io/otel/sdk/metric \
  go.opentelemetry.io/otel/sdk/log \
  go.opentelemetry.io/otel/exporters/otlp/otlptrace/otlptracehttp \
  go.opentelemetry.io/otel/exporters/otlp/otlpmetric/otlpmetrichttp \
  go.opentelemetry.io/otel/exporters/otlp/otlplog/otlploghttp \
  go.opentelemetry.io/otel/log/global \
  go.opentelemetry.io/contrib/bridges/otelslog
```

For HTTP middleware and client propagation, also add `go.opentelemetry.io/contrib/instrumentation/net/http/otelhttp`.

## Configure environment variables

```sh
OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
OTEL_EXPORTER_OTLP_ENDPOINT=https://ingest.orvo.sh
OTEL_EXPORTER_OTLP_HEADERS="Authorization=Bearer YOUR_INGESTION_KEY"
OTEL_SERVICE_NAME=checkout-api
OTEL_RESOURCE_ATTRIBUTES="deployment.environment.name=production,service.version=9f82c1a4e7b6d5c3a2f1098e7d6c5b4a3f2e1d0c"
```

## Initialize traces, metrics, and logs

Create an `initTelemetry` helper that loads environment variables (`resource.WithFromEnv()`), registers the W3C propagator, configures all three OTLP HTTP providers, and returns a `shutdown` function to flush on exit:

```go
package main

import (
	"context"
	"errors"
	"log/slog"
	"os"
	"os/signal"
	"syscall"
	"time"

	"go.opentelemetry.io/contrib/bridges/otelslog"
	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/exporters/otlp/otlplog/otlploghttp"
	"go.opentelemetry.io/otel/exporters/otlp/otlpmetric/otlpmetrichttp"
	"go.opentelemetry.io/otel/exporters/otlp/otlptrace/otlptracehttp"
	"go.opentelemetry.io/otel/log/global"
	"go.opentelemetry.io/otel/propagation"
	sdklog "go.opentelemetry.io/otel/sdk/log"
	sdkmetric "go.opentelemetry.io/otel/sdk/metric"
	"go.opentelemetry.io/otel/sdk/resource"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
)

func initTelemetry(ctx context.Context) (func(context.Context) error, error) {
	res, err := resource.New(ctx,
		resource.WithFromEnv(),
		resource.WithProcessRuntimeDescription(),
		resource.WithTelemetrySDK(),
	)
	if err != nil {
		return nil, err
	}

	traceExp, err := otlptracehttp.New(ctx)
	if err != nil {
		return nil, err
	}
	tp := sdktrace.NewTracerProvider(
		sdktrace.WithBatcher(traceExp),
		sdktrace.WithResource(res),
	)

	metricExp, err := otlpmetrichttp.New(ctx)
	if err != nil {
		return nil, err
	}
	mp := sdkmetric.NewMeterProvider(
		sdkmetric.WithReader(sdkmetric.NewPeriodicReader(metricExp)),
		sdkmetric.WithResource(res),
	)

	logExp, err := otlploghttp.New(ctx)
	if err != nil {
		return nil, err
	}
	lp := sdklog.NewLoggerProvider(
		sdklog.WithProcessor(sdklog.NewBatchProcessor(logExp)),
		sdklog.WithResource(res),
	)

	otel.SetTracerProvider(tp)
	otel.SetMeterProvider(mp)
	global.SetLoggerProvider(lp)
	otel.SetTextMapPropagator(propagation.NewCompositeTextMapPropagator(
		propagation.TraceContext{},
		propagation.Baggage{},
	))

	shutdown := func(ctx context.Context) error {
		return errors.Join(tp.Shutdown(ctx), mp.Shutdown(ctx), lp.Shutdown(ctx))
	}
	return shutdown, nil
}

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	shutdown, err := initTelemetry(ctx)
	if err != nil {
		panic(err)
	}
	defer func() {
		flushCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = shutdown(flushCtx)
	}()

	logger := slog.New(otelslog.NewHandler("checkout-api"))
	logger.InfoContext(ctx, "service started")
}
```

Pass `r.Context()` to `logger.InfoContext(ctx, ...)` and outgoing `http.NewRequestWithContext(ctx, ...)` calls so logs and downstream spans inherit the active trace.

## Troubleshooting

- **Logs do not link to traces.** Always pass the request `ctx` (`logger.InfoContext(r.Context(), ...)`) rather than `context.Background()`.
- **Worker exits without sending telemetry.** Defer `shutdown(flushCtx)` on the main goroutine with a fresh timeout context after signal cancellation.
- **No services or edges in Service map.** Wrap handlers and outbound `http.Client` transports with `otelhttp` so `Server` and `Client` spans and W3C `traceparent` headers are emitted.
- **Dropped histograms.** Use explicit-bucket histograms (`Sum`, `Gauge`, `Histogram`); Orvo drops `ExponentialHistogram` metrics.

## Next steps

- [Verify your setup](/docs/getting-started/verify-your-setup): Confirm `Server` spans, Go runtime icons, and `slog` logs in Orvo.
- [Traces](/docs/product/traces): Filter by `service.name`, `dependency.name`, and `trace.duration`.
- [Service map](/docs/product/service-map): Inspect cross-service calls connected by `otelhttp`.
