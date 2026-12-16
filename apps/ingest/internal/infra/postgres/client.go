package postgres

import (
	"context"
	"fmt"
	"net/url"

	"github.com/exaring/otelpgx"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	semconv "go.opentelemetry.io/otel/semconv/v1.34.0"

	"github.com/orvo-sh/orvo/apps/ingest/internal/infra/postgres/db"
)

type Client struct {
	pool    *pgxpool.Pool
	queries *pgdb.Queries
}

type Config struct {
	URL      string
	MaxConns int32
}

func New(ctx context.Context, config Config) (*Client, error) {
	if config.MaxConns < 0 {
		return nil, fmt.Errorf("postgres: pool size must be positive")
	}
	postgresURL, err := url.Parse(config.URL)
	if err != nil {
		return nil, fmt.Errorf("postgres: parse URL: %w", err)
	}

	query := postgresURL.Query()
	query.Del("uselibpqcompat")
	singleUse := query.Get("orvo_single_use") == "true"
	query.Del("orvo_single_use")
	postgresURL.RawQuery = query.Encode()

	poolConfig, err := pgxpool.ParseConfig(postgresURL.String())
	if err != nil {
		return nil, fmt.Errorf("postgres: parse config: %w", err)
	}

	if config.MaxConns > 0 {
		poolConfig.MaxConns = config.MaxConns
	}

	poolConfig.ConnConfig.Tracer = otelpgx.NewTracer(otelpgx.WithTracerAttributes(
		semconv.ServerAddress(poolConfig.ConnConfig.Host),
		semconv.ServerPort(int(poolConfig.ConnConfig.Port)),
	))
	if singleUse {
		poolConfig.MaxConns = 1
		poolConfig.AfterRelease = func(*pgx.Conn) bool { return false }
	}

	pool, err := pgxpool.NewWithConfig(ctx, poolConfig)
	if err != nil {
		return nil, fmt.Errorf("postgres: create pool: %w", err)
	}

	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("postgres: ping failed: %w", err)
	}

	return &Client{
		pool:    pool,
		queries: pgdb.New(pool),
	}, nil
}

func (client *Client) Pool() *pgxpool.Pool {
	return client.pool
}

func (client *Client) Queries() *pgdb.Queries {
	return client.queries
}

func (client *Client) WithTx(tx pgx.Tx) *pgdb.Queries {
	return client.queries.WithTx(tx)
}

func (client *Client) Ping(ctx context.Context) error {
	if err := client.pool.Ping(ctx); err != nil {
		return fmt.Errorf("postgres: ping failed: %w", err)
	}

	return nil
}

func (client *Client) Close() {
	client.pool.Close()
}
