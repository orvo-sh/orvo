type Severity = 'error' | 'warn' | 'info' | 'debug';
type Log = {
  id: string;
  time: string;
  severity: Severity;
  service: string;
  message: string;
  scope?: string;
  attributes: Record<string, string>;
};

/** The minute around a failed checkout, as it appears in the product screenshots. */
const logs: Log[] = [
  {
    id: 'checkout-failed',
    time: '14:29:49',
    severity: 'error',
    service: 'checkout-api',
    message: 'POST /v1/checkout failed: payment confirmation timed out',
    attributes: { 'event.name': 'checkout.failed', 'http.route': '/v1/checkout' }
  },
  {
    id: 'stock-released',
    time: '14:29:49',
    severity: 'info',
    service: 'inventory-service',
    message: 'Released inventory reservation after checkout failure',
    attributes: { 'event.name': 'request.completed' }
  },
  {
    id: 'pool-timeout',
    time: '14:29:49',
    severity: 'error',
    service: 'payments-service',
    message: 'PostgreSQL connection acquisition timed out after 1800 ms',
    scope: 'pg-pool @ 3.10.1',
    attributes: {
      'error.type': 'PoolAcquireTimeout',
      'db.system.name': 'postgresql',
      'db.pool.active': '20',
      'db.pool.idle': '0',
      'db.pool.wait_ms': '1800'
    }
  },
  {
    id: 'rates',
    time: '14:29:49',
    severity: 'info',
    service: 'shipping-service',
    message: 'Shipping rates calculated for 3 available carriers',
    attributes: { 'event.name': 'request.completed' }
  },
  {
    id: 'checkout-started',
    time: '14:29:48',
    severity: 'info',
    service: 'checkout-api',
    message: 'POST /v1/checkout started',
    attributes: { 'event.name': 'checkout.started', 'http.route': '/v1/checkout' }
  },
  {
    id: 'cart-loaded',
    time: '14:29:48',
    severity: 'debug',
    service: 'cart-service',
    message: 'Loaded 3 line items from shopping cart',
    attributes: { 'event.name': 'request.completed' }
  },
  {
    id: 'provider-502',
    time: '14:29:46',
    severity: 'error',
    service: 'payments-service',
    message: 'Payment provider returned 502',
    attributes: { 'event.name': 'provider.failed', 'http.response.status_code': '502' }
  },
  {
    id: 'pool-saturated',
    time: '14:29:44',
    severity: 'warn',
    service: 'payments-service',
    message: 'PostgreSQL pool saturated: 20 active connections, 0 idle',
    scope: 'pg-pool @ 3.10.1',
    attributes: { 'db.system.name': 'postgresql', 'db.pool.active': '20' }
  },
  {
    id: 'order-paid',
    time: '14:29:42',
    severity: 'info',
    service: 'payments-service',
    message: 'Payment confirmed for order ord_7Kq2',
    attributes: { 'event.name': 'payment.confirmed' }
  },
  {
    id: 'stock-reserved',
    time: '14:29:41',
    severity: 'info',
    service: 'inventory-service',
    message: 'Reserved stock for 3 line items',
    attributes: { 'event.name': 'request.completed' }
  }
];

type Operator = 'eq' | 'neq' | 'contains';
type Filter = { attribute: string; operator: Operator; value: string };

const operators: Record<Operator, { label: string; symbol: string }> = {
  eq: { label: 'equals', symbol: '=' },
  neq: { label: 'not equals', symbol: '≠' },
  contains: { label: 'contains', symbol: 'contains' }
};

/** What a filter reads from a log. The names are the app's. */
const fields: Record<string, (log: Log) => string | undefined> = {
  message: (log) => log.message,
  status: (log) => log.severity.toUpperCase(),
  service: (log) => log.service,
  'attribute.db.system.name': (log) => log.attributes['db.system.name'],
  'attribute.event.name': (log) => log.attributes['event.name']
};

const matches = (log: Log, { attribute, operator, value }: Filter) => {
  const actual = fields[attribute]?.(log);
  if (actual === undefined) return false;
  if (operator === 'contains') return actual.toLowerCase().includes(value.toLowerCase());
  return operator === 'eq' ? actual === value : actual !== value;
};

const valuesOf = (attribute: string) => [
  ...new Set(logs.map((log) => fields[attribute]!(log)).filter((value) => value !== undefined))
];

export { fields, logs, matches, operators, valuesOf, type Filter, type Log, type Operator };
