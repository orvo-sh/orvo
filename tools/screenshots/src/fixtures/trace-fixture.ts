// Synthetic Cartlane checkout trace. Timings and diagnosis describe the same failure.
const start = Date.parse('2026-11-26T12:29:48Z');
const span = (
  id: string,
  parent: string,
  name: string,
  offset: number,
  duration: number,
  error = false,
  extras: {
    kind?: number;
    service_name?: string;
    span_attributes?: Record<string, string>;
    resource_attributes?: Record<string, string>;
    scope_name?: string;
    status_message?: string;
  } = {}
) => ({
  span_id: id,
  parent_span_id: parent,
  trace_id: 'cartlane-checkout',
  name,
  service_name: extras.service_name ?? 'checkout-api',
  kind: extras.kind ?? 1,
  start_time: new Date(start + offset).toISOString(),
  end_time: new Date(start + offset + duration).toISOString(),
  duration_ns: duration * 1_000_000,
  status_code: error ? 2 : 1,
  status_message: extras.status_message ?? '',
  scope_name: extras.scope_name ?? '',
  span_attributes: extras.span_attributes ?? {},
  resource_attributes: extras.resource_attributes ?? { 'telemetry.sdk.language': 'nodejs' },
  scope_attributes: {}
});
const spans = [
  span('request', '', 'POST /v1/checkout', 0, 1842, true, { kind: 2, status_message: 'HTTP 500' }),
  span('middleware', 'request', 'request.middleware', 0, 8),
  span('session', 'middleware', 'auth.getSession', 1, 5),
  span('session-query', 'session', 'SELECT sessions', 2, 3, false, {
    kind: 3,
    span_attributes: { 'db.system.name': 'postgresql' }
  }),
  span('resolve', 'request', 'checkout.resolve', 8, 1834),
  span('checkout', 'resolve', 'checkout.createOrder', 12, 1826, true),
  span('payment', 'checkout', 'payments.confirm', 18, 1804, true, {
    service_name: 'payments-service'
  }),
  span('pool', 'payment', 'postgres.pool.acquire', 20, 1800, true, {
    kind: 3,
    service_name: 'payments-service',
    span_attributes: {
      'db.system.name': 'postgresql',
      'server.address': 'pg-primary.internal',
      'server.port': '5432'
    },
    status_message: 'connection acquisition timeout: waited 1800ms'
  }),
  span('connect', 'pool', 'tcp.connect', 20, 2, false, { service_name: 'payments-service' }),
  span('inventory', 'checkout', 'inventory.reserve', 22, 950),
  span('stock', 'inventory', 'SELECT inventory', 24, 820, false, {
    kind: 3,
    span_attributes: { 'db.system.name': 'postgresql' }
  }),
  span('stock-connect', 'stock', 'tcp.connect', 24, 2),
  span('stock-update', 'inventory', 'UPDATE inventory', 850, 118, false, {
    kind: 3,
    span_attributes: { 'db.system.name': 'postgresql' }
  }),
  span('stock-commit', 'stock-update', 'COMMIT', 966, 2, false, {
    kind: 3,
    span_attributes: { 'db.system.name': 'postgresql' }
  }),
  span('cart', 'checkout', 'cart.getItems', 26, 930),
  span('cart-query', 'cart', 'SELECT cart_items', 28, 920, false, {
    kind: 3,
    span_attributes: { 'db.system.name': 'postgresql' }
  }),
  span('cart-connect', 'cart-query', 'tcp.connect', 28, 2),
  span('customer', 'checkout', 'customers.getCustomer', 30, 690),
  span('customer-query', 'customer', 'SELECT customers', 32, 680, false, {
    kind: 3,
    span_attributes: { 'db.system.name': 'postgresql' }
  }),
  span('customer-connect', 'customer-query', 'tcp.connect', 32, 2),
  span('shipping', 'checkout', 'shipping.calculateRates', 34, 1100),
  span('shipping-request', 'shipping', 'POST /rates', 36, 1090, false, {
    kind: 3,
    span_attributes: { 'http.request.method': 'POST' }
  }),
  span('shipping-connect', 'shipping-request', 'tcp.connect', 36, 12),
  span('discount', 'checkout', 'discounts.validate', 38, 820),
  span('discount-query', 'discount', 'SELECT discounts', 40, 810, false, {
    kind: 3,
    span_attributes: { 'db.system.name': 'postgresql' }
  }),
  span('discount-connect', 'discount-query', 'tcp.connect', 40, 2),
  span('rollback', 'checkout', 'inventory.release', 1824, 14),
  span('rollback-query', 'rollback', 'UPDATE inventory', 1826, 10, false, {
    kind: 3,
    span_attributes: { 'db.system.name': 'postgresql' }
  })
];
// The FastAPI guide's example request, with timestamps and IDs normalized for capture.
const fastApiTrace = [
  span('orders', '', 'GET /orders/{order_id}', 0, 291.01, false, {
    kind: 2,
    scope_name: 'opentelemetry.instrumentation.fastapi',
    span_attributes: {
      'http.request.method': 'GET',
      'http.route': '/orders/{order_id}',
      'http.response.status_code': '200'
    }
  }),
  span('httpx', 'orders', 'GET', 277.98, 12.06, false, {
    kind: 3,
    scope_name: 'opentelemetry.instrumentation.httpx',
    span_attributes: {
      'http.request.method': 'GET',
      'url.full': 'http://127.0.0.1:8000/health',
      'http.response.status_code': '200'
    }
  }),
  span('health', 'httpx', 'GET /health', 289.11, 0.58, false, {
    kind: 2,
    scope_name: 'opentelemetry.instrumentation.fastapi',
    span_attributes: { 'http.route': '/health', 'http.response.status_code': '200' }
  })
].map((item) => ({
  ...item,
  trace_id: 'fastapi-orders-demo',
  service_name: 'fastapi-demo',
  resource_attributes: { 'telemetry.sdk.language': 'python' }
}));

const diagnosis = `The checkout request failed while confirming payment. I followed the trace through Cartlane’s checkout and payment services.

- The failing operation was \`payments.confirm\`, which requested a PostgreSQL connection.
- The connection pool rejected the request after reaching its limit:

> connection acquisition timeout: waited **1.80 s**; **20 of 20 connections** in use; no idle connections available.

- \`POST /v1/checkout\` returned HTTP **500** and ran for **1.84 s**. Inventory was released after the failure.

## Likely cause

The payment service exhausted its database connection pool during a burst of checkout traffic. Other queries completed; the payment connection wait accounts for **98%** of this request’s duration.

\`payments.confirm\` may be holding connections while waiting for the payment provider. Check for long-running transactions: concurrent checkouts can exhaust the pool.

\`\`\`sql
SELECT state, count(*)
FROM pg_stat_activity
WHERE application_name = 'payments-service'
GROUP BY state;
\`\`\`

Check for idle transactions and move the provider call outside the database transaction. Keep the payment idempotency key so retries cannot charge a customer twice.

## Next steps

1. Inspect active payment transactions and their age.
2. Bound provider timeouts and always release connections.
3. Compare pool wait time with checkout concurrency before increasing the pool size.
`;
export { spans, diagnosis, fastApiTrace };
