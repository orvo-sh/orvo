package ingesthttp

import (
	"context"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"strings"
	"sync/atomic"
	"time"

	"go.opentelemetry.io/contrib/instrumentation/net/http/otelhttp"

	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/services/authservice"
	"github.com/orvo-sh/orvo/apps/ingest/internal/domain/services/ingestservice"
	"github.com/orvo-sh/orvo/apps/ingest/internal/http/handlers"
	httpmiddleware "github.com/orvo-sh/orvo/apps/ingest/internal/http/middleware"
	appotel "github.com/orvo-sh/orvo/apps/ingest/internal/otel"
	"github.com/orvo-sh/orvo/apps/ingest/pkg/util"
)

type requestIDContextKey struct{}

type Config struct {
	Ready func(context.Context) error
	Host  string
	Port  string
	// UptimeProberToken is the bearer token uptime probers present. Empty
	// disables the uptime endpoints.
	UptimeProberToken string
	// MaxConcurrentRequests bounds telemetry requests handled at once. Heartbeat,
	// uptime, and deployment requests have a separate allowance of the same size.
	// Zero uses the default.
	MaxConcurrentRequests int
}

type Server struct {
	errors     chan error
	stopping   *atomic.Bool
	logger     *slog.Logger
	httpServer *http.Server
	listener   net.Listener
}

func New(
	authService authservice.Service,
	ingestService ingestservice.Service,
	logger *slog.Logger,
	config Config,
) (*Server, error) {
	mux := http.NewServeMux()
	stopping := &atomic.Bool{}
	maxConcurrentRequests := config.MaxConcurrentRequests
	if maxConcurrentRequests <= 0 {
		maxConcurrentRequests = defaultMaxConcurrentRequests
	}
	telemetry := newAdmission(maxConcurrentRequests, admissionWait)
	// Separate slots: a heartbeat turned away by busy telemetry reads as a missed
	// check-in and opens a false incident.
	signals := newAdmission(maxConcurrentRequests, admissionWait)
	resolveIngestionKey := httpmiddleware.NewIngestionKeyResolver(authService)
	mux.Handle("/v1/logs", otelhttp.WithRouteTag("/v1/logs", telemetry.limit(resolveIngestionKey(handlers.NewLogsHandler(ingestService)))))
	mux.Handle("/v1/traces", otelhttp.WithRouteTag("/v1/traces", telemetry.limit(resolveIngestionKey(handlers.NewTracesHandler(ingestService)))))
	mux.Handle("/v1/metrics", otelhttp.WithRouteTag("/v1/metrics", telemetry.limit(resolveIngestionKey(handlers.NewMetricsHandler(ingestService)))))
	mux.Handle("/v1/deployments", otelhttp.WithRouteTag("/v1/deployments", signals.limit(resolveIngestionKey(handlers.NewDeploymentsHandler(ingestService)))))
	proberAuth := httpmiddleware.NewProberAuth(config.UptimeProberToken)
	mux.Handle("/v1/uptime/targets", otelhttp.WithRouteTag("/v1/uptime/targets", signals.limit(proberAuth(handlers.NewUptimeTargetsHandler(ingestService)))))
	mux.Handle("/v1/uptime/results", otelhttp.WithRouteTag("/v1/uptime/results", signals.limit(proberAuth(handlers.NewUptimeResultsHandler(ingestService)))))
	mux.Handle("/v1/heartbeats/{token}", otelhttp.WithRouteTag("/v1/heartbeats/{token}", signals.limit(http.HandlerFunc(handlers.NewHeartbeatHandler(ingestService)))))
	mux.Handle("/health", otelhttp.WithRouteTag("/health", http.HandlerFunc(func(writer http.ResponseWriter, _ *http.Request) {
		writer.Header().Set("Content-Type", "application/json")
		writer.WriteHeader(http.StatusOK)
		_, _ = writer.Write([]byte(`{"ok":true}`))
	})))
	mux.Handle("/ready", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), time.Second)
		defer cancel()
		if stopping.Load() || (config.Ready != nil && config.Ready(ctx) != nil) {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(`{"ok":true}`))
	}))

	serverLogger := logger.With("component", "http")
	handler := chain(
		otelhttp.NewHandler(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if stopping.Load() && r.URL.Path != "/health" && r.URL.Path != "/ready" {
				w.Header().Set("Retry-After", "1")
				w.WriteHeader(503)
				return
			}
			mux.ServeHTTP(w, r)
		}), "ingest.http", otelhttp.WithFilter(func(request *http.Request) bool {
			return request.Header.Get("X-Orvo-Self-Telemetry") != "true" && !strings.HasPrefix(request.URL.Path, "/v1/heartbeats/")
		})),
		func(next http.Handler) http.Handler {
			return http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
				if request.Header.Get("X-Orvo-Self-Telemetry") == "true" {
					request = request.WithContext(appotel.WithSelfTelemetry(request.Context()))
				}
				next.ServeHTTP(writer, request)
			})
		},
		func(next http.Handler) http.Handler {
			return http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
				requestID := request.Header.Get("X-Request-Id")
				if requestID == "" {
					requestID = util.GenerateID("req")
				}

				writer.Header().Set("X-Request-Id", requestID)
				ctx := context.WithValue(request.Context(), requestIDContextKey{}, requestID)
				next.ServeHTTP(writer, request.WithContext(ctx))
			})
		},
		func(next http.Handler) http.Handler {
			return http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
				startedAt := time.Now()
				recorder := &responseRecorder{ResponseWriter: writer}
				next.ServeHTTP(recorder, request)
				if recorder.status == 0 {
					recorder.status = http.StatusOK
				}

				if recorder.status >= http.StatusBadRequest {
					serverLogger.WarnContext(request.Context(), "Request: request failed",
						slog.String("method", request.Method),
						slog.String("route", request.Pattern),
						slog.Int("status", recorder.status),
						slog.Int("response_bytes", recorder.bytes),
						slog.Duration("duration", time.Since(startedAt)),
						slog.String("request_id", requestIDFromContext(request.Context())),
					)
				}
			})
		},
		func(next http.Handler) http.Handler {
			return http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
				writer.Header().Set("Access-Control-Allow-Origin", "*")
				writer.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type, Content-Encoding, Idempotency-Key, Traceparent, Tracestate, Baggage, "+"X-Orvo-Self-Telemetry")
				writer.Header().Set("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS")
				writer.Header().Set("Access-Control-Max-Age", "86400")
				if request.Method == http.MethodOptions {
					writer.WriteHeader(http.StatusNoContent)
					return
				}
				next.ServeHTTP(writer, request)
			})
		},
	)

	addr := net.JoinHostPort(config.Host, config.Port)
	listener, err := net.Listen("tcp", addr)
	if err != nil {
		return nil, fmt.Errorf("listen ingest http on %s: %w", addr, err)
	}

	return &Server{
		errors:   make(chan error, 1),
		stopping: stopping,
		logger:   serverLogger,
		httpServer: &http.Server{
			Addr:              addr,
			Handler:           handler,
			ReadHeaderTimeout: 5 * time.Second,
			ReadTimeout:       15 * time.Second,
			WriteTimeout:      15 * time.Second,
			IdleTimeout:       60 * time.Second,
		},
		listener: listener,
	}, nil
}

type responseRecorder struct {
	http.ResponseWriter
	status int
	bytes  int
}

func (recorder *responseRecorder) WriteHeader(status int) {
	if recorder.status != 0 {
		return
	}
	recorder.status = status
	recorder.ResponseWriter.WriteHeader(status)
}

func (recorder *responseRecorder) Write(bytes []byte) (int, error) {
	if recorder.status == 0 {
		recorder.WriteHeader(http.StatusOK)
	}
	count, err := recorder.ResponseWriter.Write(bytes)
	recorder.bytes += count
	return count, err
}

func requestIDFromContext(ctx context.Context) string {
	requestID, _ := ctx.Value(requestIDContextKey{}).(string)
	return requestID
}

func (server *Server) Start() {
	go func() {
		server.logger.Info("Start: serving http", slog.String("addr", server.listener.Addr().String()))
		if err := server.httpServer.Serve(server.listener); err != nil && err != http.ErrServerClosed {
			server.logger.Error("Start: http server stopped unexpectedly", slog.Any("error", err))
			server.errors <- err
		}
	}()
}

func (server *Server) Errors() <-chan error { return server.errors }

func (server *Server) Shutdown(ctx context.Context) error {
	server.stopping.Store(true)
	if err := server.httpServer.Shutdown(ctx); err != nil {
		return fmt.Errorf("shutdown ingest http server: %w", err)
	}

	return nil
}

func chain(next http.Handler, middlewares ...func(http.Handler) http.Handler) http.Handler {
	for index := len(middlewares) - 1; index >= 0; index-- {
		next = middlewares[index](next)
	}

	return next
}
