```sh
go mod init example.com/telemetry-demo
go get go.opentelemetry.io/otel@v1.48.0 go.opentelemetry.io/otel/sdk/trace \
  go.opentelemetry.io/otel/sdk/metric go.opentelemetry.io/otel/sdk/log \
  go.opentelemetry.io/otel/exporters/otlp/otlptrace/otlptracehttp \
  go.opentelemetry.io/otel/exporters/otlp/otlpmetric/otlpmetrichttp \
  go.opentelemetry.io/otel/exporters/otlp/otlplog/otlploghttp \
  go.opentelemetry.io/contrib/bridges/otelslog
```
