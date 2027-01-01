Create `server.go` to initialize exporters before building the router and to drain the HTTP server before flushing telemetry.

```go
package main

import (
    "context"
    "errors"
    "log"
    "net/http"
    "os"
    "os/signal"
    "syscall"
    "time"
)

func serve(router func() http.Handler) {
    ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
    defer stop()
    shutdown, err := startTelemetry(ctx)
    if err != nil {
        log.Fatal(err)
    }
    defer func() {
        if err := shutdown(); err != nil {
            log.Print(err)
        }
    }()

    srv := &http.Server{
        Addr: "127.0.0.1:8080", Handler: router(), ReadHeaderTimeout: 5 * time.Second,
    }
    serveErr := make(chan error, 1)
    go func() { serveErr <- srv.ListenAndServe() }()

    select {
    case err := <-serveErr:
        if !errors.Is(err, http.ErrServerClosed) {
            log.Print(err)
        }
    case <-ctx.Done():
        drain, cancel := context.WithTimeout(context.Background(), 5*time.Second)
        defer cancel()
        if err := srv.Shutdown(drain); err != nil {
            log.Print(err)
        }
    }
}
```
