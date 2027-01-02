type Icon =
  | 'nodejs'
  | 'go'
  | 'python'
  | 'rust'
  | 'postgresql'
  | 'stripe'
  | 'redis'
  | 'kafka'
  | 'resend';
type MapNode = {
  id: string;
  /** Callers sit on the left and what they call on the right. */
  column: 0 | 1 | 2 | 3;
  y: number;
  icon: Icon;
  kind: 'service' | 'database' | 'messaging' | 'external';
  total: number;
  errors: number;
  p95: number;
};
type Edge = { from: string; to: string; total: number; errors: number };

const NODE = { width: 166, height: 104 };
const GAP = 42;
const PAD = 12;
const ROW = 120;
const WIDTH = PAD * 2 + NODE.width * 4 + GAP * 3;
const HEIGHT = PAD * 2 + ROW * 4 + NODE.height;
const row = (index: number) => PAD + index * ROW;

// The same shop, hour, and numbers as the product screenshots.
// prettier-ignore
const nodes: MapNode[] = [
  { id: 'api-gateway', column: 0, y: row(1.5), icon: 'go', kind: 'service', total: 518420, errors: 1142, p95: 89 },
  { id: 'checkout-api', column: 1, y: row(3), icon: 'nodejs', kind: 'service', total: 64820, errors: 612, p95: 412 },
  { id: 'auth-service', column: 2, y: row(0), icon: 'go', kind: 'service', total: 148200, errors: 14, p95: 38 },
  { id: 'inventory-service', column: 2, y: row(1), icon: 'python', kind: 'service', total: 94180, errors: 24, p95: 162 },
  { id: 'shipping-service', column: 2, y: row(2), icon: 'rust', kind: 'service', total: 41920, errors: 12, p95: 94 },
  { id: 'payments-service', column: 2, y: row(3), icon: 'nodejs', kind: 'service', total: 28450, errors: 1084, p95: 1820 },
  { id: 'notifications', column: 2, y: row(4), icon: 'nodejs', kind: 'service', total: 22640, errors: 6, p95: 186 },
  { id: 'redis', column: 3, y: row(0), icon: 'redis', kind: 'database', total: 132680, errors: 0, p95: 11 },
  { id: 'postgres', column: 3, y: row(1), icon: 'postgresql', kind: 'database', total: 178420, errors: 428, p95: 84 },
  { id: 'kafka', column: 3, y: row(2), icon: 'kafka', kind: 'messaging', total: 48390, errors: 4, p95: 28 },
  { id: 'api.stripe.com', column: 3, y: row(3), icon: 'stripe', kind: 'external', total: 24180, errors: 648, p95: 816 },
  { id: 'api.resend.com', column: 3, y: row(4), icon: 'resend', kind: 'external', total: 18420, errors: 6, p95: 214 }
];
const edge = (from: string, to: string, total: number, errors: number): Edge => ({
  from,
  to,
  total,
  errors
});
/** Busiest first, as the side panel lists them. */
const edges: Edge[] = [
  edge('api-gateway', 'auth-service', 148200, 14),
  edge('api-gateway', 'inventory-service', 52400, 9),
  edge('api-gateway', 'checkout-api', 64820, 612),
  edge('auth-service', 'redis', 96400, 0),
  edge('auth-service', 'postgres', 34200, 6),
  edge('checkout-api', 'inventory-service', 41780, 15),
  edge('checkout-api', 'shipping-service', 41920, 12),
  edge('checkout-api', 'payments-service', 28450, 1084),
  edge('checkout-api', 'notifications', 18420, 6),
  edge('checkout-api', 'postgres', 62100, 28),
  edge('inventory-service', 'redis', 24180, 0),
  edge('inventory-service', 'postgres', 37300, 0),
  edge('shipping-service', 'redis', 12100, 0),
  edge('payments-service', 'postgres', 44820, 394),
  edge('payments-service', 'api.stripe.com', 24180, 648),
  edge('payments-service', 'kafka', 27360, 4),
  edge('notifications', 'kafka', 21030, 0),
  edge('notifications', 'api.resend.com', 18420, 6)
].sort((a, b) => b.total - a.total);

const column = (node: MapNode) => PAD + node.column * (NODE.width + GAP);

/** Square corners, slightly rounded, like the lines on the app's map. */
const rounded = (points: [number, number][]) => {
  let path = `M${points[0]![0]} ${points[0]![1]}`;
  for (let i = 1; i < points.length; i += 1) {
    const [x, y] = points[i]!;
    const next = points[i + 1];
    const [px, py] = points[i - 1]!;
    const before = Math.hypot(x - px, y - py);
    const after = next ? Math.hypot(next[0] - x, next[1] - y) : 0;
    const radius = Math.min(8, before / 2, after / 2);
    if (!next || !radius) {
      path += `L${x} ${y}`;
      continue;
    }
    path += `L${x - ((x - px) * radius) / before} ${y - ((y - py) * radius) / before}`;
    path += `Q${x} ${y} ${x + ((next[0] - x) * radius) / after} ${y + ((next[1] - y) * radius) / after}`;
  }
  return path;
};

const route = (from: MapNode, to: MapNode) => {
  const start = column(from) + NODE.width;
  const end = column(to) - 2;
  const y1 = from.y + NODE.height / 2;
  const y2 = to.y + NODE.height / 2;
  const turn = start + GAP / 2;
  // Checkout talks to Postgres past the services, so its line runs between two rows of them.
  if (from.column === 1 && to.column === 3) {
    const lane = from.y - (ROW - NODE.height) / 2;
    const last = end - GAP / 2;
    return rounded([
      [start, y1],
      [turn, y1],
      [turn, lane],
      [last, lane],
      [last, y2],
      [end, y2]
    ]);
  }
  if (y1 === y2)
    return rounded([
      [start, y1],
      [end, y2]
    ]);
  return rounded([
    [start, y1],
    [turn, y1],
    [turn, y2],
    [end, y2]
  ]);
};

export { column, edges, HEIGHT, NODE, nodes, route, WIDTH, type Icon, type MapNode };
