---
title: .NET
seoTitle: OpenTelemetry for .NET workers and console apps
description: Export ActivitySource spans, Meter instruments, and ILogger logs from a framework-free .NET application over OTLP HTTP.
updated: 2027-01-01
order: 6
---

# OpenTelemetry for .NET

Use `ActivitySource` for spans, `Meter` for metrics, and `ILogger` for logs. Register your sources with the OpenTelemetry SDK so it listens to those instruments and exports their data.

<!-- otel:framework-links -->

## Install and configure

Use a supported .NET SDK. This example uses .NET 10.

```sh
dotnet new console -o orvo-worker
cd orvo-worker
dotnet add package Microsoft.Extensions.Hosting
dotnet add package OpenTelemetry.Extensions.Hosting
dotnet add package OpenTelemetry.Exporter.OpenTelemetryProtocol
```

<!-- otel:otlp-env -->

## Run a standalone job

Replace `Program.cs`. `UseOtlpExporter()` configures all three signals in one place from the process environment.

```csharp
using System.Diagnostics;
using System.Diagnostics.Metrics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using OpenTelemetry;
using OpenTelemetry.Metrics;
using OpenTelemetry.Trace;

using var source = new ActivitySource("Billing");
using var meter = new Meter("Billing");
var completed = meter.CreateCounter<long>("billing.jobs.completed");

var builder = Host.CreateApplicationBuilder(args);
builder.Services.AddOpenTelemetry()
    .WithTracing(tracing => tracing.AddSource("Billing"))
    .WithMetrics(metrics => metrics.AddMeter("Billing"))
    .UseOtlpExporter();

using var host = builder.Build();
await host.StartAsync();
try
{
    using var span = source.StartActivity("billing.reconcile");
    completed.Add(1);
    host.Services.GetRequiredService<ILoggerFactory>()
        .CreateLogger("Billing").LogInformation("Reconciliation completed");
}
finally
{
    await host.StopAsync();
}
```

Run `dotnet run`. The host disposes the telemetry providers on exit.

<!-- otel:verify-traces -->

Check **Metrics** for the completed-jobs counter. In **Logs** look for the reconciliation message and open its trace. A span that comes back as `null` usually means that the source has no listener or the span wasn't sampled. Ensure `AddSource` uses the name you passed to `ActivitySource`.

## Deploy and troubleshoot

- Add `OpenTelemetry.Instrumentation.Http` for outgoing `HttpClient` calls and register `AddHttpClientInstrumentation()` on the trace builder. Other clients may require separate libraries.
- Apply `OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf` in the actual process environment. The default protocol may be gRPC. If the host can only send gRPC, use a [Collector](/docs/opentelemetry/collector).
- Keep the host and its providers alive while work is in progress. Respect cancellation and let the host dispose providers before process exit.
- The .NET zero-code agent is another setup option when you can control process startup. Use one pipeline for each signal and instrumentation source.

See the [.NET OpenTelemetry overview](https://learn.microsoft.com/en-us/dotnet/core/diagnostics/observability-with-otel).
