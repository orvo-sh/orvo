---
title: Gin
seoTitle: OpenTelemetry for Gin middleware and routes
description: Add otelgin to a Gin router, trace request handlers and database work, and follow slog messages to their traces in Orvo.
updated: 2027-01-01
order: 2
---

# OpenTelemetry for Gin

Install `otelgin` at the start of the middleware chain. It extracts inbound trace context, sets the route template, and makes the span context available through `c.Request.Context()`.

## Install and configure

Use Go 1.26 or newer. Skip `go mod init` in an existing module.

<!-- otel:go-install -->

```sh
go get github.com/gin-gonic/gin go.opentelemetry.io/contrib/instrumentation/github.com/gin-gonic/gin/otelgin
```

<!-- otel:otlp-env -->

## Configure the providers and server

Create `telemetry.go`.

<!-- otel:go-sdk -->

<!-- otel:go-server -->

## Instrument a Gin route

Create `main.go`.

```go
package main

import (
    "net/http"
    "time"

    "github.com/gin-gonic/gin"
    "go.opentelemetry.io/contrib/bridges/otelslog"
    "go.opentelemetry.io/contrib/instrumentation/github.com/gin-gonic/gin/otelgin"
    "go.opentelemetry.io/otel"
)

func main() {
    serve(func() http.Handler {
        router := gin.New()
        router.Use(otelgin.Middleware("gin-demo"))
        router.Use(gin.Recovery())
        logger := otelslog.NewLogger("inventory")

        router.GET("/items/:id", func(c *gin.Context) {
            ctx, span := otel.Tracer("inventory").Start(c.Request.Context(), "inventory.lookup")
            defer span.End()

            time.Sleep(75 * time.Millisecond)
            logger.InfoContext(ctx, "Inventory looked up")
            c.JSON(http.StatusOK, gin.H{"id": c.Param("id")})
        })
        return router
    })
}
```

Run `go run .`, then `curl -fsS http://127.0.0.1:8080/items/42`.

<!-- otel:verify-traces -->

Open the templated `/items/:id` request and the `inventory.lookup` span. If a real lookup uses `database/sql`, pass `ctx` to `QueryContext` and instrument the actual database driver. A slow child operation under a fast middleware path points you toward the lookup. The inventory log uses the child's trace context.

## Deploy and troubleshoot

- Register the tracing middleware before groups and routes. For intentionally scoped tracing, attach it once to the group that owns the endpoints.
- Register recovery inside the tracing middleware so the resulting HTTP status is recorded on the span. Check status on rejected requests if authentication middleware aborts the chain.
- Don't retain a Gin context outside its request. For asynchronous work, pass the necessary values and a suitable Go context to the worker. Use the SDK instruments for domain metrics and keep request dimensions bounded.

See [otelgin](https://pkg.go.dev/go.opentelemetry.io/contrib/instrumentation/github.com/gin-gonic/gin/otelgin) and the [Go SDK guide](/docs/opentelemetry/go).
