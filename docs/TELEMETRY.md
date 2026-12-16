# Telemetry delivery

Logs, traces, and metrics follow this path:

`client → ingest API → JetStream file storage → telemetry writer → ClickHouse → PostgreSQL usage → JetStream ACK`

The API returns OTLP HTTP 200 only after JetStream confirms publication. It does
not wait for ClickHouse or promise immediate query visibility. No payload is
buffered in PostgreSQL or retained in an API process after admission. The broker
must use file storage and `sync_interval: always` to make that acknowledgement
survive a broker process restart. Disk loss still requires replication or a
recoverable backup; a single broker is not highly available.

## Failure behavior

- Broker unavailable, queue full, or local admission slots occupied: HTTP 503
  with `Retry-After`. Oversized decoded/enveloped requests return 413.
- PostgreSQL unavailable: fresh cached policies can serve admission briefly;
  expired or missing entries fail with 503. `/ready` fails while PG is down.
  Writers defer delivery until PostgreSQL recovers. Existing accepted messages
  remain in JetStream. The main app and Stripe are outside this request path.
- ClickHouse unavailable: admission continues within queue capacity. Writers
  retry without ACK. A failure after the ClickHouse insert also leaves the
  message pending until usage bookkeeping commits successfully.
- Broker capacity is bounded and uses `DiscardNew`, with no message age expiry
  or delivery-attempt limit. Invalid or unknown-version envelopes remain pending
  with a one-hour retry delay. Operators must repair/replay them, not purge them.
- Deleting an app deliberately discards its pending telemetry; the writer's app
  lock fences deletion so queued work cannot recreate deleted data.

## Retry and usage semantics

Each accepted envelope has a receipt ID and deterministic ClickHouse record IDs.
All writers serialize the same receipt with a PostgreSQL row lock. They check
for previously inserted record IDs within the batch timestamp range, using a
Bloom skip index, and use ClickHouse insert deduplication tokens
before retrying missing rows. Usage increments and the delivered receipt marker
commit in one PostgreSQL transaction. Redelivery after a lost ACK skips a
completed receipt and cannot charge it again.

This is an at-least-once delivery system, not a distributed transaction across
ClickHouse and PostgreSQL. Ambiguous ClickHouse inserts and materialized-view
failures remain operational reconciliation cases. Keep receipt metadata;
deleting it weakens accounting deduplication. It contains no telemetry payload.

Clients can provide an `Idempotency-Key` (at most 255 bytes). The API hashes it
with the app, signal, and decoded request body. Identical retries across API
replicas reuse a receipt; NATS suppresses publication duplicates for ten minutes
and PostgreSQL protects accounting beyond that window. A client retry without
this header is a new receipt and may duplicate telemetry and usage. The same
key with changed content is also a new receipt.

Usage is attributed to the billing period captured at acceptance. A message
delivered after that period closes is marked `closed_period`; its bytes remain
in the receipt ledger for reconciliation and are not charged to the new period.
Existing app billing workers continue syncing aggregate usage to Stripe.

## Cache and quotas

Each API replica owns two bounded in-process caches: ingestion-key resolution
and organization billing/usage/retention policy. Each holds up to 10,000 entries,
refreshes on demand after five seconds, and coalesces concurrent lookups. Raw
ingestion keys are not stored in cache entries. There is no stale grace period:
an expired entry requires PostgreSQL. Revocation and plan changes can take up to
the TTL to become visible; time-based trial/grace expiry is checked on every
request. The TTL is configured with `INGEST_POLICY_CACHE_TTL`.

Quotas are soft. Admission checks a cached usage snapshot without reserving bytes
or locking an organization row. Overshoot can include both the refresh interval
and the entire undelivered backlog, so it is not bounded to a fixed byte amount.
The writer increments usage only after the ClickHouse write.

## Heartbeats and deployments

Heartbeat monitor state and incident transitions still commit synchronously in
PostgreSQL. Only heartbeat history goes through JetStream and ClickHouse; its
bytes are unmetered. The state commit and history publication are separate: a
503 publication failure can occur after the live state updated, and a client
retry can add another history check-in. Deployment-marker requests retain their
synchronous PostgreSQL behavior.

## Replicas and shutdown

Additional APIs share the same stream. Additional writers bind to the same
durable pull consumer, `telemetry-writer-v1`; do not create a consumer per writer.
Any replica can process any envelope. The initial API bounds concurrent admitted
requests to two, the writer fetches one envelope at a time, and ClickHouse inserts
use at most 1,000 records per chunk. Each envelope is at most 15 MiB and 10,000
records. The stream is also capped at 100,000 queued envelopes to bound broker
index memory. This bounds work without an in-memory backlog.

SIGTERM stops API admission and allows up to 30 seconds for active HTTP requests.
Writer SIGTERM stops fetching and gives its current delivery up to 45 seconds,
with progress ACKs extending the delivery lease. Give the writer at least 60
seconds before SIGKILL. An unfinished delivery remains pending and another writer
retries it. Deploying either process leaves NATS running. Health endpoints are
process liveness/readiness checks; they are not end-to-end write/read canaries.

## Self-observability

Both processes export their own traces and logs to Orvo when `OTEL_ENDPOINT`
and `OTEL_INGESTION_KEY` are set (`orvo-ingest` and `orvo-telemetry-writer`).
Publishing creates a `PRODUCER` span and injects W3C trace context into the NATS
message headers; the writer extracts it and processes each envelope in a
`CONSUMER` span, so the service map links ingest to the writer and a request's
trace continues through the queue into ClickHouse and PostgreSQL. Requests
marked `X-Orvo-Self-Telemetry` carry an `Orvo-Self-Telemetry` message header
across the broker, and the writer neither traces nor logs their delivery, so
Orvo's own telemetry cannot feed back into the queue. In production the writer's
logs are exported only through OpenTelemetry; without an endpoint they are dropped.
