/** Hand-drawn shapes as point lists. Deterministic, so the server and the browser draw the same line. */
export type Pt = readonly [number, number];
export type Stroke = Pt[];

const rnd = (n: number) => {
  const x = Math.sin(n * 91.7 + 47.3) * 9631.17;
  return x - Math.floor(x);
};
/** Low-frequency hand wobble. Different seeds give the redrawn-by-hand "line boil". */
export const wobble = (pts: Stroke, seed: number, amount: number): Stroke => {
  let along = 0;
  return pts.map(([x, y], i) => {
    // Phase follows distance travelled, so long and short strokes wander alike.
    if (i) along += Math.hypot(x - pts[i - 1]![0], y - pts[i - 1]![1]);
    const n = (k: number) => {
      const t = along / 42 + k * 13.1 + seed * 5.7,
        a = Math.floor(t),
        u = t - a,
        s = u * u * (3 - 2 * u);
      return (rnd(a) * (1 - s) + rnd(a + 1) * s - 0.5) * 2 * amount;
    };
    return [x + n(1), y + n(2)] as const;
  });
};
export const toPath = (p: Stroke) => {
  if (p.length < 2) return '';
  let d = `M${p[0]![0].toFixed(1)} ${p[0]![1].toFixed(1)}`;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)]!,
      b = p[i]!,
      c = p[i + 1]!,
      e = p[Math.min(p.length - 1, i + 2)]!;
    d += `C${(b[0] + (c[0] - a[0]) / 6).toFixed(1)} ${(b[1] + (c[1] - a[1]) / 6).toFixed(1)} ${(c[0] - (e[0] - b[0]) / 6).toFixed(1)} ${(c[1] - (e[1] - b[1]) / 6).toFixed(1)} ${c[0].toFixed(1)} ${c[1].toFixed(1)}`;
  }
  return d;
};
export const lengthOf = (p: Stroke) =>
  p.reduce((n, q, i) => (i ? n + Math.hypot(q[0] - p[i - 1]![0], q[1] - p[i - 1]![1]) : 0), 0);
/** Even points along a Catmull-Rom curve through the given knots. */
export const through = (knots: Stroke, per = 10): Stroke => {
  const out: Pt[] = [];
  for (let i = 0; i < knots.length - 1; i++) {
    const a = knots[Math.max(0, i - 1)]!,
      b = knots[i]!,
      c = knots[i + 1]!,
      d = knots[Math.min(knots.length - 1, i + 2)]!;
    for (let j = 0; j < per; j++) {
      const t = j / per,
        t2 = t * t,
        t3 = t2 * t;
      const at = (k: 0 | 1) =>
        0.5 *
        (2 * b[k] +
          (c[k] - a[k]) * t +
          (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 +
          (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3);
      out.push([at(0), at(1)]);
    }
  }
  return [...out, knots.at(-1)!];
};
export const line = (a: Pt, b: Pt, n = 8): Stroke =>
  Array.from(
    { length: n + 1 },
    (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n] as const
  );
export const ring = (
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  turns = 1.14,
  start = -2.2
): Stroke =>
  Array.from({ length: 34 }, (_, i) => {
    const t = i / 33,
      a = start + t * turns * Math.PI * 2,
      k = 1.06 - t * 0.1;
    return [
      cx + Math.cos(a) * rx * k,
      cy + Math.sin(a) * ry * (k + Math.sin(a * 2) * 0.02)
    ] as const;
  });
export const sparkle = (cx: number, cy: number, s: number, pinch = 0.2): Stroke =>
  Array.from({ length: 49 }, (_, i) => {
    const a = (i / 48) * Math.PI * 2 - Math.PI / 2,
      c = Math.cos(a),
      d = Math.sin(a);
    const r = s / Math.pow(Math.abs(c) ** 0.62 + Math.abs(d) ** 0.62, 1 / 0.62);
    return [cx + c * r * (1 + pinch * 0.2), cy + d * r * (1 + pinch * 0.2)] as const;
  });
export const zigzag = (
  x: number,
  y: number,
  w: number,
  h: number,
  n: number,
  slant = 0.5
): Stroke =>
  Array.from(
    { length: n + 1 },
    (_, i) => [x + (w * i) / n + (i % 2 ? h * slant : 0), i % 2 ? y : y + h] as const
  );
/** Moves a line sideways by `d`, square to its direction, so stripes keep their width on steep parts. */
export const beside = (p: Stroke, d: number): Stroke =>
  p.map(([x, y], i) => {
    const a = p[Math.max(0, i - 1)]!,
      b = p[Math.min(p.length - 1, i + 1)]!;
    const n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [x - ((b[1] - a[1]) / n) * d, y + ((b[0] - a[0]) / n) * d] as const;
  });
/** Splits long runs so a curve doesn't loop back where a short run meets a long one. */
export const evenly = (p: Stroke, longest: number): Stroke =>
  p.flatMap((to, i) => {
    if (!i) return [to];
    const from = p[i - 1]!;
    const pieces = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / longest);
    return Array.from({ length: pieces }, (_, k) => {
      const t = (k + 1) / pieces;
      return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t] as const;
    });
  });
