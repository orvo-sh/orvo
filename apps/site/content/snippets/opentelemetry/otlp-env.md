Copy your app's key from **Settings → Ingestion keys** and set these variables in the process that runs the example.

```sh
export ORVO_INGESTION_KEY='YOUR_INGESTION_KEY'
export OTEL_EXPORTER_OTLP_ENDPOINT=https://ingest.orvo.sh
export OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
export OTEL_EXPORTER_OTLP_HEADERS="Authorization=Bearer%20${ORVO_INGESTION_KEY}"
export OTEL_SERVICE_NAME={{service}}
```

The exporter decodes `%20` to the space after `Bearer`. The base URL lets the SDK append `/v1/traces`, `/v1/metrics`, or `/v1/logs`. A signal-specific endpoint must include the full path. Keep the key in server-side secrets. For self-hosted Orvo, use your [ingest URL](/docs/getting-started/self-hosting).
