---
title: Quarkus
seoTitle: OpenTelemetry for Quarkus REST
description: Configure the Quarkus OpenTelemetry extension for OTLP HTTP, instrument REST and CDI work, and export traces to Orvo.
updated: 2027-01-01
order: 2
---

# OpenTelemetry for Quarkus

Use the `quarkus-opentelemetry` extension for Quarkus REST and CDI instrumentation. It owns SDK initialization and integrates with the Quarkus lifecycle. This example runs on the JVM; test the extension and the signals you rely on separately for a native build.

## Add the extension

Use JDK 21 and Maven. Add the `opentelemetry` extension to an existing Quarkus REST app, or generate a small project with both extensions.

```sh
mvn io.quarkus.platform:quarkus-maven-plugin:4.0.2:create \
  -DprojectGroupId=example -DprojectArtifactId=quarkus-demo \
  -DjavaVersion=21 -Dextensions='rest,opentelemetry'
cd quarkus-demo
```

## Configure Quarkus OTLP HTTP export

Copy your app's key from **Settings → Ingestion keys** and provide it to the server process as `ORVO_INGESTION_KEY`. Add these values to `src/main/resources/application.properties`. Use your local ingest URL for [self-hosted Orvo](/docs/getting-started/self-hosting).

```properties
quarkus.application.name=quarkus-demo
quarkus.otel.traces.sampler.arg=1.0
quarkus.otel.exporter.otlp.endpoint=https://ingest.orvo.sh
quarkus.otel.exporter.otlp.protocol=http/protobuf
quarkus.otel.exporter.otlp.headers=Authorization=Bearer ${ORVO_INGESTION_KEY}
```

This uses the extension's exporter configuration. The sample ratio is set to `1.0` so a single test request produces a trace. Choose a lower ratio in production when you need to control trace volume. If your project overrides the traces protocol or endpoint independently, check the signal-specific properties too.

## Add a REST resource with a CDI span

Save as `src/main/java/example/StockResource.java`.

```java
package example;

import io.opentelemetry.instrumentation.annotations.WithSpan;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;

@Path("/stock")
public class StockResource {
    @Inject StockLookup lookup;

    @GET
    @Path("/{sku}")
    public String find(@PathParam("sku") String sku) {
        return lookup.find(sku);
    }
}

@ApplicationScoped
class StockLookup {
    @WithSpan("stock.lookup")
    String find(String sku) {
        return sku + " is available";
    }
}
```

```sh
mvn -q -DskipTests package
java -jar target/quarkus-app/quarkus-run.jar
```

Send `curl -fsS http://127.0.0.1:8080/stock/demo`.

<!-- otel:verify-traces -->

Look for the REST server span and `stock.lookup`. If the server span appears without the child, check that the service is a CDI bean and that the REST resource calls it through the injected bean. For a slow route, compare server and lookup duration to isolate time spent inside the service.

## Deploy and troubleshoot

- Keep Quarkus configuration and secrets available to the process started from the packaged artifact. Verify the effective protocol if an older deployment still sends gRPC.
- Use supported Quarkus clients or explicit context propagation across custom executors or messaging boundaries. Avoid creating a second SDK in a CDI bean.
- The example configures traces. For additional signals, review the platform version's [logging](https://quarkus.io/guides/opentelemetry-logging) and [metrics](https://quarkus.io/guides/opentelemetry-metrics) setup, including build-time enablement and stability. Enable only the pipelines you intend to export.

See the [Quarkus OpenTelemetry reference](https://quarkus.io/guides/opentelemetry) and the [Java guide](/docs/opentelemetry/java).
