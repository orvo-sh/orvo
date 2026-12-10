// Synthetic Cartlane checkout trace. Timings and diagnosis describe the same failure.
const start = Date.parse("2026-11-26T12:29:48Z");
const span = (
  id: string,
  parent: string,
  name: string,
  offset: number,
  duration: number,
  error = false,
) => ({
  span_id: id,
  parent_span_id: parent,
  trace_id: "cartlane-checkout",
  name,
  service_name: "checkout-api",
  start_time: new Date(start + offset).toISOString(),
  end_time: new Date(start + offset + duration).toISOString(),
  duration_ns: duration * 1_000_000,
  status_code: error ? 2 : 1,
});
const spans = [
  span("request", "", "POST /v1/checkout", 0, 1842, true),
  span("middleware", "request", "request.middleware", 0, 8),
  span("session", "middleware", "auth.getSession", 1, 5),
  span("session-query", "session", "SELECT sessions", 2, 3),
  span("resolve", "request", "checkout.resolve", 8, 1834),
  span("checkout", "resolve", "checkout.createOrder", 12, 1826, true),
  span("payment", "checkout", "payments.confirm", 18, 1804, true),
  span("pool", "payment", "postgres.pool.acquire", 20, 1800, true),
  span("connect", "pool", "tcp.connect", 20, 2),
  span("inventory", "checkout", "inventory.reserve", 22, 950),
  span("stock", "inventory", "SELECT inventory", 24, 820),
  span("stock-connect", "stock", "tcp.connect", 24, 2),
  span("stock-update", "inventory", "UPDATE inventory", 850, 118),
  span("stock-commit", "stock-update", "COMMIT", 966, 2),
  span("cart", "checkout", "cart.getItems", 26, 930),
  span("cart-query", "cart", "SELECT cart_items", 28, 920),
  span("cart-connect", "cart-query", "tcp.connect", 28, 2),
  span("customer", "checkout", "customers.getCustomer", 30, 690),
  span("customer-query", "customer", "SELECT customers", 32, 680),
  span("customer-connect", "customer-query", "tcp.connect", 32, 2),
  span("shipping", "checkout", "shipping.calculateRates", 34, 1100),
  span("shipping-request", "shipping", "POST /rates", 36, 1090),
  span("shipping-connect", "shipping-request", "tcp.connect", 36, 12),
  span("discount", "checkout", "discounts.validate", 38, 820),
  span("discount-query", "discount", "SELECT discounts", 40, 810),
  span("discount-connect", "discount-query", "tcp.connect", 40, 2),
  span("rollback", "checkout", "inventory.release", 1824, 14),
  span("rollback-query", "rollback", "UPDATE inventory", 1826, 10),
];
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
export { spans, diagnosis };
