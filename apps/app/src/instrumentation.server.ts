import { createSelfTelemetrySampler } from "$lib/server/self-telemetry-sampler";
import { createHttpServerSpanProcessor } from "$lib/server/http-server-spans";
import { dev } from "$app/environment";
import { env } from "$env/dynamic/private";
import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";
import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-http";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-proto";
import {
  defaultResource,
  resourceFromAttributes,
} from "@opentelemetry/resources";
import {
  BatchLogRecordProcessor,
  LoggerProvider,
} from "@opentelemetry/sdk-logs";
import { NodeSDK, tracing } from "@opentelemetry/sdk-node";
import {
  ATTR_DEPLOYMENT_ENVIRONMENT_NAME,
  ATTR_SERVICE_NAME,
  ATTR_SERVICE_VERSION,
} from "@opentelemetry/semantic-conventions";
import { createAddHookMessageChannel } from "import-in-the-middle";
import { register } from "node:module";

// Vite can reload hooks without replacing the registered tracer provider.
// Keep their route bridge attached to the processor that provider owns.
const telemetryGlobal = globalThis as typeof globalThis & {
  __orvoHttpServerSpans?: ReturnType<typeof createHttpServerSpanProcessor>;
  __orvoTelemetryInitialized?: boolean;
  __orvoLoggerProvider?: LoggerProvider;
  __orvoTelemetrySdk?: NodeSDK;
};
const httpServerSpans = (telemetryGlobal.__orvoHttpServerSpans ??=
  createHttpServerSpanProcessor());
let loggerProvider = telemetryGlobal.__orvoLoggerProvider ?? null;
const orvoOtlpBaseUrl = process.env.OTEL_ENDPOINT ?? env.OTEL_ENDPOINT;
const orvoIngestKey = process.env.OTEL_INGESTION_KEY ?? env.OTEL_INGESTION_KEY;

if (dev && (!orvoOtlpBaseUrl || !orvoIngestKey)) {
  console.warn(
    "[otel] Self-telemetry is disabled. Set OTEL_ENDPOINT and OTEL_INGESTION_KEY, then restart the app.",
  );
}

if (
  orvoOtlpBaseUrl &&
  orvoIngestKey &&
  !telemetryGlobal.__orvoTelemetryInitialized
) {
  const { registerOptions } = createAddHookMessageChannel();

  register("import-in-the-middle/hook.mjs", import.meta.url, registerOptions);

  const version = process.env.ORVO_BUILD_SHA;
  const resource = defaultResource().merge(
    resourceFromAttributes({
      [ATTR_SERVICE_NAME]: "orvo-app-server",
      ...(version ? { [ATTR_SERVICE_VERSION]: version } : {}),
      [ATTR_DEPLOYMENT_ENVIRONMENT_NAME]: dev ? "development" : "production",
    }),
  );

  const sdk = new NodeSDK({
    serviceName: "orvo-app-server",
    resource,
    sampler: createSelfTelemetrySampler(),
    spanProcessors: [
      httpServerSpans.processor,
      new tracing.BatchSpanProcessor(
        new OTLPTraceExporter({
          url: new URL("/v1/traces", orvoOtlpBaseUrl).toString(),
          headers: {
            Authorization: `Bearer ${orvoIngestKey}`,
            "X-Orvo-Self-Telemetry": "true",
          },
        }),
      ),
    ],
    instrumentations: [
      getNodeAutoInstrumentations({
        "@opentelemetry/instrumentation-pg": {
          requireParentSpan: true,
          // Pool checkouts are not calls to the database; keep map counts to queries.
          ignoreConnectSpans: true,
        },
      }),
    ],
  });

  void sdk.start();
  telemetryGlobal.__orvoTelemetrySdk = sdk;

  loggerProvider = new LoggerProvider({
    resource,
    processors: [
      new BatchLogRecordProcessor(
        new OTLPLogExporter({
          url: new URL("/v1/logs", orvoOtlpBaseUrl).toString(),
          headers: {
            Authorization: `Bearer ${orvoIngestKey}`,
            "X-Orvo-Self-Telemetry": "true",
          },
        }),
        {
          scheduledDelayMillis: 1000,
          maxExportBatchSize: 64,
          maxQueueSize: 512,
        },
      ),
    ],
  });
  telemetryGlobal.__orvoLoggerProvider = loggerProvider;
  telemetryGlobal.__orvoTelemetryInitialized = true;
}

// Flush spans and logs still waiting in their batch processors.
const shutdownTelemetry = async () => {
  await Promise.allSettled([
    telemetryGlobal.__orvoTelemetrySdk?.shutdown(),
    loggerProvider?.shutdown(),
  ]);
};

export { httpServerSpans, loggerProvider, shutdownTelemetry };
