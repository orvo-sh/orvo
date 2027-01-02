---
title: ASP.NET Core
seoTitle: OpenTelemetry for ASP.NET Core APIs
description: Capture ASP.NET Core server and HttpClient spans, request metrics, and correlated ILogger records in Orvo.
updated: 2027-01-01
order: 1
---

# OpenTelemetry for ASP.NET Core

Capture inbound request spans and metrics with ASP.NET Core instrumentation, and send correlated application logs through the same host. The example uses a minimal API and one custom `ActivitySource`.

## Install and configure

Use .NET 10 or a compatible supported SDK. Skip the project creation command in an existing ASP.NET Core project.

```sh
dotnet new web -o orvo-web
cd orvo-web
dotnet add package OpenTelemetry.Extensions.Hosting
dotnet add package OpenTelemetry.Exporter.OpenTelemetryProtocol
dotnet add package OpenTelemetry.Instrumentation.AspNetCore
dotnet add package OpenTelemetry.Instrumentation.Http
```

<!-- otel:otlp-env -->

## Instrument a minimal API

Replace `Program.cs`.

```csharp
using System.Diagnostics;
using OpenTelemetry;
using OpenTelemetry.Logs;
using OpenTelemetry.Metrics;
using OpenTelemetry.Trace;

using var source = new ActivitySource("Inventory");
var builder = WebApplication.CreateBuilder(args);

builder.Services.Configure<OpenTelemetryLoggerOptions>(options =>
{
    options.IncludeFormattedMessage = true;
    options.IncludeScopes = true;
});

builder.Services.AddOpenTelemetry()
    .WithTracing(tracing => tracing
        .AddAspNetCoreInstrumentation()
        .AddHttpClientInstrumentation()
        .AddSource("Inventory"))
    .WithMetrics(metrics => metrics
        .AddAspNetCoreInstrumentation()
        .AddHttpClientInstrumentation())
    .UseOtlpExporter();

var app = builder.Build();
app.MapGet("/stock/{sku}", async (string sku, ILogger<Program> logger, CancellationToken ct) =>
{
    using var span = source.StartActivity("stock.lookup");
    await Task.Delay(100, ct);
    logger.LogInformation("Stock lookup completed for {Sku}", sku);
    return Results.Ok(new { sku, available = true });
});
await app.RunAsync();
```

```sh
dotnet run --no-launch-profile --urls http://127.0.0.1:5000
```

Send `curl -fsS http://127.0.0.1:5000/stock/demo`.

<!-- otel:verify-traces -->

Look for the templated server route and the `stock.lookup` child. In **Logs**, the structured message should link to the same trace. In **Metrics**, the native request duration instrument and Orvo's trace-derived request metrics can both help track this route. SDK metrics may arrive on a longer interval.

## Deploy and troubleshoot

- `Activity.Current` flows through ordinary asynchronous calls. For detached tasks, hand off work with a propagated parent and create a new activity in the worker.
- Attach the ASP.NET Core instrumentation once and use the host's shutdown lifecycle to dispose providers. If you're running zero-code instrumentation or an Aspire service-defaults assembly, review which SDK is already registered before adding this block.
- `AddHttpClientInstrumentation()` covers outgoing `HttpClient` requests. For SQL dependencies, check the actual database client's OpenTelemetry integration. Correlate the longest child span with its application log before changing request timeouts.

See the [ASP.NET Core tracing reference](https://opentelemetry.io/docs/languages/dotnet/traces/getting-started-aspnetcore/) and [.NET SDK guide](/docs/opentelemetry/dotnet).
