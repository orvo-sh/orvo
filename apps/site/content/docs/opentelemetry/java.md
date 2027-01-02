---
title: Java
seoTitle: OpenTelemetry for Java applications and JVM jobs
description: Use the OpenTelemetry Java agent and API to export JVM spans, custom metrics, and application logs over OTLP HTTP.
updated: 2027-01-01
order: 5
---

# OpenTelemetry for Java

The OpenTelemetry Java agent initializes the SDK and instruments supported libraries when the JVM starts. Use the Java API with the same agent to mark application operations, including those in a standalone JVM job.

<!-- otel:framework-links -->

## Install and configure

Use JDK 17 or later and Maven for the standalone example.

<!-- otel:java-agent -->

<!-- otel:otlp-env -->

## Run a JVM job with a custom span

Save as `Job.java`. The agent owns SDK registration, and `GlobalOpenTelemetry` gives the code access to its tracer and meter.

```java
import io.opentelemetry.api.GlobalOpenTelemetry;
import io.opentelemetry.api.trace.Span;
import io.opentelemetry.context.Scope;
import java.util.logging.Logger;

class Job {
    public static void main(String[] args) {
        var otel = GlobalOpenTelemetry.get();
        Span span = otel.getTracer("billing").spanBuilder("billing.reconcile").startSpan();
        try (Scope scope = span.makeCurrent()) {
            otel.getMeter("billing").counterBuilder("billing.jobs.completed").build().add(1);
            Logger.getLogger("billing").info("Reconciliation completed");
        } finally {
            span.end();
        }
    }
}
```

```xml
<project xmlns="http://maven.apache.org/POM/4.0.0">
  <modelVersion>4.0.0</modelVersion>
  <groupId>example</groupId>
  <artifactId>orvo-worker</artifactId>
  <version>1.0.0</version>
  <dependencies>
    <dependency>
      <groupId>io.opentelemetry</groupId>
      <artifactId>opentelemetry-api</artifactId>
      <version>1.69.1</version>
    </dependency>
  </dependencies>
</project>
```

Save this as `pom.xml` next to `Job.java`. Download the API dependencies and compile the class before attaching the agent.

```sh
mvn -q dependency:copy-dependencies -DoutputDirectory=lib
javac -cp 'lib/*' Job.java
OTEL_LOGS_EXPORTER=otlp java -javaagent:./opentelemetry-javaagent.jar -cp '.:lib/*' Job
```

<!-- otel:verify-traces -->

Look for `billing.reconcile` and the `billing.jobs.completed` counter. For an existing service, the [supported library matrix](https://opentelemetry.io/docs/zero-code/java/agent/supported-libraries/) lists which runtimes, libraries, and log appenders the installed agent can instrument. Use the relevant application logging bridge if you need logs correlated to the active span.

## Deploy and troubleshoot

- Attach `-javaagent` before `-jar` or set it through `JAVA_TOOL_OPTIONS` in the runtime container. Let the JVM shut down normally so the agent can flush its batches.
- If you intentionally manage the SDK yourself, use the [Java SDK autoconfigure module](https://opentelemetry.io/docs/languages/java/configuration/) with an OTLP exporter and lifecycle ownership in your application.
- When wrapping executor or queue work, carry context across the handoff and scope the child span inside the worker. HTTP request spans should have stable route templates.
- If `http/protobuf` connections fail, verify that the protocol and endpoint variables reach the Java process. Use the [Collector](/docs/opentelemetry/collector) if your deployment sends gRPC.
