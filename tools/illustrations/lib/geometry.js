// Points in, points out. Everything is deterministic: the same seed always draws the same line.

/** Repeatable "random" number from 0 to 1. */
export const rnd = (n) => {
  const x = Math.sin(n * 91.7 + 47.3) * 9631.17;
  return x - Math.floor(x);
};

/**
 * The hand wobble. Moves points by up to `amount`, changing about every `wave` units along the line.
 * Use a longer `wave` for wide marks: at 42, a mark over 100 px wide gets a nibbled edge.
 */
export const wobble = (points, seed, amount, wave = 42) => {
  let along = 0;
  return points.map(([x, y], i) => {
    if (i) along += Math.hypot(x - points[i - 1][0], y - points[i - 1][1]);
    const n = (k) => {
      const t = along / wave + k * 13.1 + seed * 5.7;
      const a = Math.floor(t);
      const u = t - a;
      const s = u * u * (3 - 2 * u);
      return (rnd(a) * (1 - s) + rnd(a + 1) * s - 0.5) * 2 * amount;
    };
    return [x + n(1), y + n(2)];
  });
};

/** A curve through a few hand-placed knots. */
export const through = (knots, per = 10) => {
  const out = [];
  for (let i = 0; i < knots.length - 1; i++) {
    const a = knots[Math.max(0, i - 1)];
    const b = knots[i];
    const c = knots[i + 1];
    const d = knots[Math.min(knots.length - 1, i + 2)];
    for (let j = 0; j < per; j++) {
      const t = j / per;
      const at = (k) =>
        0.5 *
        (2 * b[k] +
          (c[k] - a[k]) * t +
          (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t ** 2 +
          (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3);
      out.push([at(0), at(1)]);
    }
  }
  return [...out, knots.at(-1)];
};

/** Like `through`, but spaced so loops stay round when the knots are uneven. Used for tangles. */
export const loopThrough = (knots, per = 14) => {
  const out = [];
  const gap = (p, q) => Math.max(1e-3, Math.hypot(p[0] - q[0], p[1] - q[1]) ** 0.5);
  for (let i = 0; i < knots.length - 1; i++) {
    const a = knots[Math.max(0, i - 1)];
    const b = knots[i];
    const c = knots[i + 1];
    const d = knots[Math.min(knots.length - 1, i + 2)];
    const t0 = 0;
    const t1 = t0 + gap(a, b);
    const t2 = t1 + gap(b, c);
    const t3 = t2 + gap(c, d);
    for (let j = 0; j < per; j++) {
      const t = t1 + ((t2 - t1) * j) / per;
      const mix = (p, q, x, y) =>
        [0, 1].map((n) => (p[n] * (y - t)) / (y - x) + (q[n] * (t - x)) / (y - x));
      const a1 = mix(a, b, t0, t1);
      const a2 = mix(b, c, t1, t2);
      const a3 = mix(c, d, t2, t3);
      out.push(mix(mix(a1, a2, t0, t2), mix(a2, a3, t1, t3), t1, t2));
    }
  }
  return [...out, knots.at(-1)];
};

/** Knots along part of an ellipse, in degrees. 0 is right, 90 is down. Drop these into a strand to add a loop. */
export const arc = (x, y, rx, ry, from, to) => {
  const n = Math.max(2, Math.round(Math.abs(to - from) / 30));
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    return [x + Math.cos(t) * rx, y + Math.sin(t) * ry];
  });
};

/** Evenly spaced points, `step` px apart. */
export const resample = (points, step) => {
  const out = [points[0]];
  let acc = 0;
  for (let i = 1; i < points.length; i++) {
    let a = points[i - 1];
    const b = points[i];
    let left = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (acc + left >= step) {
      const t = (step - acc) / left;
      a = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      out.push(a);
      left = Math.hypot(b[0] - a[0], b[1] - a[1]);
      acc = 0;
    }
    acc += left;
  }
  out.push(points.at(-1));
  return out;
};

/** Smooths evenly spaced points, so joins between loops don't kink. The ends stay put. */
export const soften = (points, sigma) => {
  const last = points.length - 1;
  const at = (i) => {
    if (i >= 0 && i <= last) return points[i];
    const [end, mirror] =
      i < 0
        ? [points[0], points[Math.min(-i, last)]]
        : [points[last], points[Math.max(0, 2 * last - i)]];
    return [2 * end[0] - mirror[0], 2 * end[1] - mirror[1]];
  };
  return average(points, sigma, at);
};

const average = (points, sigma, at) =>
  points.map((_, i) => {
    let x = 0;
    let y = 0;
    let w = 0;
    for (let k = -sigma * 3; k <= sigma * 3; k++) {
      const g = Math.exp((-k * k) / (2 * sigma * sigma));
      const q = at(i + k);
      x += q[0] * g;
      y += q[1] * g;
      w += g;
    }
    return [x / w, y / w];
  });

/** A rounded, lopsided block from four corners, clockwise from top left. Keep the corners slightly uneven. */
export const block = (corners, radius, seed) => {
  const out = [];
  for (let i = 0; i < 4; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % 4];
    const n = corners[(i + 2) % 4];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const m = Math.hypot(n[0] - b[0], n[1] - b[1]);
    for (let t = radius / l; t < 1 - radius / l; t += 9 / l) {
      const bow = Math.sin(t * Math.PI) * 4 * (i % 2 ? 1 : -1);
      out.push([
        a[0] + (b[0] - a[0]) * t + ((b[1] - a[1]) / l) * bow,
        a[1] + (b[1] - a[1]) * t - ((b[0] - a[0]) / l) * bow
      ]);
    }
    const p0 = [b[0] - ((b[0] - a[0]) * radius) / l, b[1] - ((b[1] - a[1]) * radius) / l];
    const p2 = [b[0] + ((n[0] - b[0]) * radius) / m, b[1] + ((n[1] - b[1]) * radius) / m];
    for (let t = 0; t <= 1; t += 0.12)
      out.push([0, 1].map((z) => (1 - t) ** 2 * p0[z] + 2 * t * (1 - t) * b[z] + t * t * p2[z]));
  }
  const even = resample([...out, out[0]], 6).slice(0, -1);
  const round = average(even, 3, (i) => even[(i + even.length) % even.length]);
  const push = (i, k) => {
    const u = (i / even.length) * Math.PI * 2;
    return Math.sin(u * 2 + seed * k) * 1.8 + Math.sin(u * 5 + seed * 2.3 * k) * 0.9;
  };
  return round.map((q, i) => [q[0] + push(i, 1), q[1] + push(i, 1.7)]);
};

/** Points to an SVG path string. */
export const toPath = (p) => {
  if (p.length < 2) return '';
  const f = (n) => n.toFixed(1);
  let d = `M${f(p[0][0])} ${f(p[0][1])}`;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)];
    const b = p[i];
    const c = p[i + 1];
    const e = p[Math.min(p.length - 1, i + 2)];
    d += `C${f(b[0] + (c[0] - a[0]) / 6)} ${f(b[1] + (c[1] - a[1]) / 6)} ${f(c[0] - (e[0] - b[0]) / 6)} ${f(c[1] - (e[1] - b[1]) / 6)} ${f(c[0])} ${f(c[1])}`;
  }
  return d;
};
