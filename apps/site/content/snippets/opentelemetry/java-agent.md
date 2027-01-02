Download the [OpenTelemetry Java agent](https://opentelemetry.io/docs/zero-code/java/agent/) into the directory where you run the app.

```sh
curl -fsSL -o opentelemetry-javaagent.jar \
  https://github.com/open-telemetry/opentelemetry-java-instrumentation/releases/latest/download/opentelemetry-javaagent.jar
```

Pin the agent release in your build or deployment once you have verified its library compatibility.
