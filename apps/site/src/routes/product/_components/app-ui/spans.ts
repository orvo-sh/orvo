/**
 * One checkout at the demo store, before and after payments v2.14.3. The failed one matches the trace
 * in the product screenshots, which come from `tools/screenshots/src/fixtures/trace-fixture.ts`.
 */
type Span = {
  id: string;
  name: string;
  depth: number;
  /** Milliseconds from the start of the trace. */
  start: number;
  ms: number;
  error?: string;
  icon?: 'nodejs' | 'postgresql' | 'stripe' | 'http';
  service?: string;
  kind?: 'Server' | 'Client';
  attributes?: Record<string, string>;
};

const postgres = {
  'db.system.name': 'postgresql',
  'server.address': 'pg-primary.internal',
  'server.port': '5432'
};
const request = { 'http.request.method': 'POST', 'http.route': '/v1/checkout' };
const query = (id: string, name: string, depth: number, start: number, ms: number): Span => ({
  id,
  name,
  depth,
  start,
  ms,
  icon: 'postgresql',
  kind: 'Client',
  attributes: postgres
});

// prettier-ignore
const healthyCheckout: Span[] = [
  { id: 'request', name: 'POST /v1/checkout', depth: 0, start: 0, ms: 186, icon: 'nodejs', kind: 'Server', attributes: { ...request, 'http.response.status_code': '200' } },
  { id: 'middleware', name: 'request.middleware', depth: 1, start: 0, ms: 8 },
  { id: 'session', name: 'auth.getSession', depth: 2, start: 1, ms: 5 },
  query('session-query', 'SELECT sessions', 3, 2, 3),
  { id: 'resolve', name: 'checkout.resolve', depth: 1, start: 8, ms: 178 },
  { id: 'checkout', name: 'checkout.createOrder', depth: 2, start: 10, ms: 173 },
  { id: 'payment', name: 'payments.confirm', depth: 3, start: 14, ms: 158, icon: 'nodejs', service: 'payments-service', kind: 'Server' },
  { ...query('pool', 'postgres.pool.acquire', 4, 16, 2), service: 'payments-service' },
  { id: 'stripe', name: 'POST /v1/payment_intents', depth: 4, start: 20, ms: 141, icon: 'stripe', service: 'payments-service', kind: 'Client', attributes: { 'http.request.method': 'POST', 'server.address': 'api.stripe.com', 'http.response.status_code': '200' } },
  { id: 'inventory', name: 'inventory.reserve', depth: 3, start: 15, ms: 34 },
  query('stock', 'SELECT inventory', 4, 16, 15),
  query('stock-update', 'UPDATE inventory', 4, 33, 14),
  { id: 'cart', name: 'cart.getItems', depth: 3, start: 16, ms: 18 },
  query('cart-query', 'SELECT cart_items', 4, 17, 14),
  { id: 'shipping', name: 'shipping.calculateRates', depth: 3, start: 17, ms: 94 },
  { id: 'shipping-request', name: 'POST /rates', depth: 4, start: 18, ms: 91, icon: 'http', kind: 'Client', attributes: { 'http.request.method': 'POST' } }
];

const poolTimeout = 'connection acquisition timeout: waited 1800ms';
// prettier-ignore
const failedCheckout: Span[] = [
  { id: 'request', name: 'POST /v1/checkout', depth: 0, start: 0, ms: 1842, error: 'HTTP 500', icon: 'nodejs', kind: 'Server', attributes: { ...request, 'http.response.status_code': '500' } },
  { id: 'middleware', name: 'request.middleware', depth: 1, start: 0, ms: 8 },
  { id: 'session', name: 'auth.getSession', depth: 2, start: 1, ms: 5 },
  query('session-query', 'SELECT sessions', 3, 2, 3),
  { id: 'resolve', name: 'checkout.resolve', depth: 1, start: 8, ms: 1834 },
  { id: 'checkout', name: 'checkout.createOrder', depth: 2, start: 12, ms: 1826, error: poolTimeout },
  { id: 'payment', name: 'payments.confirm', depth: 3, start: 18, ms: 1804, error: poolTimeout, icon: 'nodejs', service: 'payments-service', kind: 'Server' },
  { ...query('pool', 'postgres.pool.acquire', 4, 20, 1800), error: poolTimeout, service: 'payments-service' },
  { id: 'inventory', name: 'inventory.reserve', depth: 3, start: 22, ms: 950 },
  query('stock', 'SELECT inventory', 4, 24, 820),
  query('stock-update', 'UPDATE inventory', 4, 850, 118),
  { id: 'cart', name: 'cart.getItems', depth: 3, start: 26, ms: 930 },
  query('cart-query', 'SELECT cart_items', 4, 28, 920),
  { id: 'shipping', name: 'shipping.calculateRates', depth: 3, start: 34, ms: 1100 },
  { id: 'shipping-request', name: 'POST /rates', depth: 4, start: 36, ms: 1090, icon: 'http', kind: 'Client', attributes: { 'http.request.method': 'POST' } },
  { id: 'rollback', name: 'inventory.release', depth: 3, start: 1824, ms: 14 }
];

export { failedCheckout, healthyCheckout, type Span };
