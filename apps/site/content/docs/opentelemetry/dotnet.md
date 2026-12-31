---
title: .NET
seoTitle: OpenTelemetry .NET setup guide
description: Configure OpenTelemetry .NET traces, metrics, and ILogger logs to export to Orvo over OTLP HTTP/protobuf.
updated: 2026-12-31
order: 6
previous: opentelemetry/java
next: opentelemetry/rust
---

# .NET

Instrument ASP.NET Core and worker services with the official OpenTelemetry .NET SDK configured for **OTLP HTTP/protobuf**.

:::info
The OpenTelemetry .NET `OtlpExporter` defaults to **`grpc`** (`port 4317`). Orvo ingest accepts **OTLP HTTP only**, so you must set `OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf` (or `OtlpExportProtocol.HttpProtobuf` in code).
:::

## Install packages

```bash
dotnet add package OpenTelemetry.Extensions.Hosting
dotnet add package OpenTelemetry.Exporter.OpenTelemetryProtocol
dotnet add package OpenTelemetry.Instrumentation.AspNetCore
dotnet add package OpenTelemetry.Instrumentation.Http
```

## Configure environment variables

```sh
OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
OTEL_EXPORTER_OTLP_ENDPOINT=https://ingest.orvo.sh
OTEL_EXPORTER_OTLP_HEADERS="Authorization=Bearer YOUR_INGESTION_KEY"
OTEL_SERVICE_NAME=checkout-api
OTEL_RESOURCE_ATTRIBUTES="deployment.environment.name=production,service.version=9f82c1a4e7b6d5c3a2f1098e7d6c5b4a3f2e1d0c"
```

## Wire traces, metrics, and `ILogger` in `Program.cs`

```csharp
using OpenTelemetry.Logs;
using OpenTelemetry.Metrics;
using OpenTelemetry.Resources;
using OpenTelemetry.Trace;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddOpenTelemetry()
    .ConfigureResource(resource => resource
        .AddEnvironmentVariableDetector())
    .WithTracing(tracing => tracing
        .AddAspNetCoreInstrumentation()
        .AddHttpClientInstrumentation()
        .AddOtlpExporter())
    .WithMetrics(metrics => metrics
        .AddAspNetCoreInstrumentation()
        .AddHttpClientInstrumentation()
        .AddOtlpExporter());

builder.Logging.AddOpenTelemetry(logging =>
{
    logging.IncludeFormattedMessage = true;
    logging.IncludeScopes = true;
    logging.AddOtlpExporter();
});

var app = builder.Build();
app.MapGet("/health", () => Results.Ok(new { ok = true }));
app.Run();
```

`IncludeFormattedMessage = true` ensures Orvo's [Logs](/docs/product/logs) table displays the rendered log message instead of an unformatted template, while active `Activity` trace and span IDs attach automatically.

## Troubleshooting

- **Exports fail with gRPC / HTTP2 errors.** Confirm `OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf` is set in `launchSettings.json`, Docker env, or your host environment (or pass `options.Protocol = OtlpExportProtocol.HttpProtobuf` in `AddOtlpExporter`).
- **Logs show raw `{OrderId}` placeholders.** Set `logging.IncludeFormattedMessage = true` inside `AddOpenTelemetry`.
- **Missing custom histograms.** Use explicit-bucket histograms; Orvo drops `ExponentialHistogram` metrics.

## Next steps

- [Verify your setup](/docs/getting-started/verify-your-setup): Confirm ASP.NET Core spans, .NET runtime icons, and `ILogger` logs.
- [Traces](/docs/product/traces): Inspect `Server` and `HttpClient` spans across services.
- [Metrics](/docs/product/metrics): Monitor `$request.duration` and ASP.NET Core metrics.
