---
title: Spring Boot
seoTitle: OpenTelemetry for Spring Boot with the Java agent
description: Trace Spring MVC requests and JDBC dependencies with the OpenTelemetry Java agent and correlate Spring application logs.
updated: 2027-01-01
order: 1
---

# OpenTelemetry for Spring Boot

The OpenTelemetry Java agent can instrument Spring MVC and supported HTTP clients and JDBC drivers. Attach the agent to the JVM that runs the Boot application.

## Install and configure

Use JDK 21 and Maven. Create a Maven project with **Spring Web** from [Spring Initializr](https://start.spring.io/). For this example on macOS or Linux, the command below creates the project with a specific version and package name.

```sh
curl -fsS 'https://start.spring.io/starter.zip?type=maven-project&language=java&bootVersion=4.1.4&baseDir=spring-demo&artifactId=spring-demo&packageName=example.demo&javaVersion=21&dependencies=web' -o spring-demo.zip
unzip -q spring-demo.zip
cd spring-demo
```

<!-- otel:java-agent -->

<!-- otel:otlp-env -->

## Add a Spring MVC controller

Save as `src/main/java/example/demo/Orders.java`.

```java
package example.demo;

import java.util.Map;
import org.slf4j.LoggerFactory;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@RestController
class Orders {
    @GetMapping("/orders/{id}")
    Map<String, String> find(@PathVariable("id") String id) {
        LoggerFactory.getLogger(Orders.class).info("Order lookup completed");
        return Map.of("id", id);
    }
}
```

```sh
mvn -q -DskipTests package
OTEL_LOGS_EXPORTER=otlp java -javaagent:./opentelemetry-javaagent.jar \
  -jar target/spring-demo-0.0.1-SNAPSHOT.jar
```

Send `curl -fsS http://127.0.0.1:8080/orders/42`.

<!-- otel:verify-traces -->

Open the `/orders/{id}` server trace and then use the SLF4J message in **Logs** to return to the same trace. With a real JDBC-backed repository, inspect the database child spans under that request. Compare the summed query time with the server duration before investigating the controller itself. Avoid capturing bind values.

## Deploy and troubleshoot

- If your existing application uses the Spring Boot OpenTelemetry starter or a Micrometer tracing bridge, decide which setup owns request instrumentation and export. Combining pipelines that cover the same libraries can create duplicate spans or series.
- For `@Async` and custom executors, verify context propagation across the actual scheduling boundary. If the active parent is missing, use a supported task decorator or explicitly carry OpenTelemetry context.
- Spring MVC and WebFlux have different execution models. Check the [Java agent library matrix](https://opentelemetry.io/docs/zero-code/java/agent/supported-libraries/) for your stack and client version.
- Allow JVM termination hooks to run during rolling restarts. For metric export, choose explicit histograms and use stable labels for routes.

See [OpenTelemetry for Java](/docs/opentelemetry/java) and [Spring Boot observability](https://docs.spring.io/spring-boot/reference/actuator/observability.html).
