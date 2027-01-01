```go
package main

import (
    "context"
    "errors"
    "time"

    "go.opentelemetry.io/otel"
    "go.opentelemetry.io/otel/exporters/otlp/otlplog/otlploghttp"
    "go.opentelemetry.io/otel/exporters/otlp/otlpmetric/otlpmetrichttp"
    "go.opentelemetry.io/otel/exporters/otlp/otlptrace/otlptracehttp"
    "go.opentelemetry.io/otel/propagation"
    sdklog "go.opentelemetry.io/otel/sdk/log"
    sdkmetric "go.opentelemetry.io/otel/sdk/metric"
    "go.opentelemetry.io/otel/sdk/resource"
    sdktrace "go.opentelemetry.io/otel/sdk/trace"
)

func startTelemetry(ctx context.Context) (shutdown func() error, err error) {
    res := resource.Default()
    var stop []func(context.Context) error

    shutdown = func() error {
        ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
        defer cancel()
        var closeErr error
        for _, closeProvider := range stop {
            closeErr = errors.Join(closeErr, closeProvider(ctx))
        }
        return closeErr
    }
    defer func() {
        if err != nil {
            err = errors.Join(err, shutdown())
        }
    }()

    traces, err := otlptracehttp.New(ctx)
    if err != nil {
        return shutdown, err
    }
    tp := sdktrace.NewTracerProvider(sdktrace.WithBatcher(traces), sdktrace.WithResource(res))
    stop = append(stop, tp.Shutdown)

    metrics, err := otlpmetrichttp.New(ctx)
    if err != nil {
        return shutdown, err
    }
    mp := sdkmetric.NewMeterProvider(
        sdkmetric.WithReader(sdkmetric.NewPeriodicReader(metrics)),
        sdkmetric.WithResource(res),
    )
    stop = append(stop, mp.Shutdown)

    logs, err := otlploghttp.New(ctx)
    if err != nil {
        return shutdown, err
    }
    lp := sdklog.NewLoggerProvider(sdklog.WithProcessor(sdklog.NewBatchProcessor(logs)), sdklog.WithResource(res))
    stop = append(stop, lp.Shutdown)

    otel.SetTracerProvider(tp)
    otel.SetMeterProvider(mp)
    otel.SetLoggerProvider(lp)
    otel.SetTextMapPropagator(propagation.NewCompositeTextMapPropagator(
        propagation.TraceContext{},
        propagation.Baggage{},
    ))
    return shutdown, nil
}
```
