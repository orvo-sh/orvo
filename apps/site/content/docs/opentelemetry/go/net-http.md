---
title: net/http
seoTitle: OpenTelemetry for Go net/http
description: Trace standard-library ServeMux handlers and outgoing HTTP requests using otelhttp, with route templates and trace propagation.
updated: 2027-01-01
order: 1
---

# OpenTelemetry for Go net/http

Use `otelhttp` to create server spans for `http.ServeMux` requests and client spans for outbound `http.Client` calls. Keep the context from the inbound request when making downstream requests.

## Install and configure

Use Go 1.26 or newer. Skip `go mod init` in an existing module.

<!-- otel:go-install -->

```sh
go get go.opentelemetry.io/contrib/instrumentation/net/http/otelhttp@v0.73.0
```

<!-- otel:otlp-env -->

## Configure the SDK and HTTP lifecycle

Create `telemetry.go`.

<!-- otel:go-sdk -->

<!-- otel:go-server -->

## Trace an inbound and an outbound request

Create `main.go`. The local client calls a second route so you can see propagation without setting up another server.

```go
package main

import (
    "io"
    "net/http"
    "time"

    "go.opentelemetry.io/contrib/bridges/otelslog"
    "go.opentelemetry.io/contrib/instrumentation/net/http/otelhttp"
)

func main() {
    serve(func() http.Handler {
        mux := http.NewServeMux()
        client := &http.Client{Transport: otelhttp.NewTransport(http.DefaultTransport), Timeout: 2 * time.Second}
        logger := otelslog.NewLogger("gateway")

        mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) {
            w.WriteHeader(http.StatusNoContent)
        })
        mux.HandleFunc("GET /orders/{id}", func(w http.ResponseWriter, r *http.Request) {
            req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, "http://127.0.0.1:8080/health", nil)
            if err != nil {
                http.Error(w, "request creation failed", http.StatusInternalServerError)
                return
            }
            upstream, err := client.Do(req)
            if err != nil {
                http.Error(w, "upstream unavailable", http.StatusBadGateway)
                return
            }
            defer upstream.Body.Close()
            if _, err := io.Copy(io.Discard, upstream.Body); err != nil || upstream.StatusCode != http.StatusNoContent {
                http.Error(w, "upstream failed", http.StatusBadGateway)
                return
            }

            logger.InfoContext(r.Context(), "Order route completed")
            w.WriteHeader(http.StatusNoContent)
        })
        return otelhttp.NewHandler(otelhttp.RouteMiddleware(mux), "http.server", otelhttp.WithRouteTracking())
    })
}
```

Run `go run .`, then `curl -fsS -i http://127.0.0.1:8080/orders/42`.

<!-- otel:verify-traces -->

Find the inbound order request, its outbound client span, and the downstream health server span. Verify that all three are in the same trace. A slow client span with a fast downstream server span can point to network or connection time. The Go HTTP client span can include reading the response body, so always close it.

## Deploy and troubleshoot

- Use one HTTP server wrapper around the router and enable route tracking with `RouteMiddleware` and `WithRouteTracking`. Raw IDs in request dimensions fragment metrics.
- If the downstream span starts a separate trace, verify the client's transport, the request context, and W3C `traceparent` forwarding through proxies.
- In **Logs**, the order message should link to its request. In **Metrics**, compare SDK HTTP instruments with Orvo's server-span-derived request metrics.

See the [otelhttp package reference](https://pkg.go.dev/go.opentelemetry.io/contrib/instrumentation/net/http/otelhttp) and [Go SDK guide](/docs/opentelemetry/go).
