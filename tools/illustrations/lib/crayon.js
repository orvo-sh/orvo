import { block, loopThrough, resample, rnd, soften, toPath, wobble } from './geometry.js';

export const WIDTH = 2400;
export const HEIGHT = 1260;

/**
 * One drawing. Work goes onto layers; `grained` layers get the crayon texture cut into them,
 * `flat` layers don't (use those for the pale colour under a scribble).
 */
export const createSheet = async (canvas) => {
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const page = canvas.getContext('2d');
  const grain = new Image();
  grain.src = new URL('./grain.png', import.meta.url).href;
  await grain.decode();

  const layer = () =>
    Object.assign(document.createElement('canvas'), { width: WIDTH, height: HEIGHT }).getContext(
      '2d'
    );

  return {
    layer,

    /** The flat wash plus the soft white glow at the top. Always first. */
    wash(color) {
      page.fillStyle = color;
      page.fillRect(0, 0, WIDTH, HEIGHT);
      page.save();
      page.scale(WIDTH * 0.9, HEIGHT * 0.8);
      const glow = page.createRadialGradient(0.5 / 0.9, 0, 0, 0.5 / 0.9, 0, 1);
      glow.addColorStop(0, 'rgba(255,255,255,.62)');
      glow.addColorStop(0.7, 'rgba(255,255,255,0)');
      page.fillStyle = glow;
      page.fillRect(0, 0, 2, 2);
      page.restore();
    },

    flat(draw) {
      const c = layer();
      draw(c);
      page.drawImage(c.canvas, 0, 0);
    },

    /** `texture` scales and shifts the grain, for artwork that was enlarged as a whole. */
    grained(draw, texture = { scale: 1, y: 0 }) {
      const c = layer();
      draw(c);
      c.resetTransform();
      c.globalCompositeOperation = 'destination-in';
      const pattern = c.createPattern(grain, 'repeat');
      pattern.setTransform(new DOMMatrix([texture.scale, 0, 0, texture.scale, 0, texture.y]));
      c.fillStyle = pattern;
      c.fillRect(0, 0, WIDTH, HEIGHT);
      page.drawImage(c.canvas, 0, 0);
    }
  };
};

const trace = (c, points, close) => {
  c.beginPath();
  c.moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) c.lineTo(...points[i]);
  if (close) c.closePath();
};

const line = (c, points, width, color, cap = 'round') => {
  c.lineCap = cap;
  c.lineJoin = 'round';
  c.lineWidth = width;
  c.strokeStyle = color;
  trace(c, points);
  c.stroke();
};

/** One crayon stroke. `points` should already be curved and wobbled. */
export const stroke = (c, points, width, color, cap = 'round') => {
  c.lineCap = cap;
  c.lineJoin = 'round';
  c.lineWidth = width;
  c.strokeStyle = color;
  c.stroke(new Path2D(toPath(points)));
};

const GAP = 9;

/**
 * Weaves strands over and under each other, leaving a thin gap at every crossing.
 *
 * strand: { knots, width, color, seed, lead?, dips?, height? }
 * - lead: the line to follow. It stays on top, except inside `dips`: [x, y, radius] circles where it goes under.
 * - height: [phase, rise], where the other strands go up and down. Leave it out and the best fit is searched
 *   for, then reported, so it can be pasted back in to fix the crossings in place.
 */
export const weave = (c, strands) => {
  for (const s of strands)
    s.points = resample(wobble(soften(resample(loopThrough(s.knots), 6), 13), s.seed, 2.6, 150), 6);

  const crossings = [];
  strands.forEach((s, a) =>
    strands.forEach((r, b) => {
      if (b < a) return;
      for (let i = 0; i < s.points.length - 1; i++)
        for (let j = a === b ? i + 12 : 0; j < r.points.length - 1; j++) {
          const [p, q, u, v] = [s.points[i], s.points[i + 1], r.points[j], r.points[j + 1]];
          if (Math.abs(p[0] - u[0]) > 14 || Math.abs(p[1] - u[1]) > 14) continue;
          const d = (q[0] - p[0]) * (v[1] - u[1]) - (q[1] - p[1]) * (v[0] - u[0]);
          if (!d) continue;
          const t = ((u[0] - p[0]) * (v[1] - u[1]) - (u[1] - p[1]) * (v[0] - u[0])) / d;
          const w = ((u[0] - p[0]) * (q[1] - p[1]) - (u[1] - p[1]) * (q[0] - p[0])) / d;
          if (t >= 0 && t < 1 && w >= 0 && w < 1) crossings.push({ a, i, b, j });
        }
    })
  );

  const height = (s, i) => {
    if (!s.lead) return Math.sin((i * 6) / s.height[1] + s.height[0]);
    const [x, y] = s.points[i];
    const under = (s.dips ?? []).some(([dx, dy, r = 58]) => Math.hypot(x - dx, y - dy) < r);
    return under ? -2 : 2 + i * 1e-3;
  };

  const others = strands.filter((s) => !s.lead);
  if (others.some((s) => !s.height)) {
    const plain = crossings.filter((x) => !strands[x.a].lead && !strands[x.b].lead);
    const near = (s, i) => height(s, Math.min(Math.max(0, i), s.points.length - 1));
    let best = -Infinity;
    let keep;
    let n = 1;
    const next = () => rnd(n++ * 1.37);
    for (let tries = 0; tries < 20000; tries++) {
      for (const s of others) s.height = [next() * 6.28, 120 + next() * 140];
      let worst = 9;
      for (const x of plain) {
        const apart = (e) => near(strands[x.a], x.i + e) - near(strands[x.b], x.j + e);
        const side = Math.sign(apart(0));
        worst = Math.min(worst, apart(0) * side, apart(14) * side, apart(-14) * side);
        if (worst < best) break;
      }
      if (worst > best) {
        best = worst;
        keep = others.map((s) => s.height);
      }
    }
    others.forEach((s, i) => (s.height = keep[i]));
  }

  // Lay short pieces down, lowest first. Each one clears a thin gap around itself.
  const pieces = strands.flatMap((s) =>
    s.points.slice(0, -1).map((_, i) => ({ s, i, z: height(s, i) }))
  );
  pieces.sort((m, n) => m.z - n.z);
  for (const { s, i } of pieces) {
    const end = i < 4 || i > s.points.length - 6;
    c.globalCompositeOperation = 'destination-out';
    line(c, s.points.slice(Math.max(0, i - 1), i + 3), s.width + GAP * 2, '#000', 'butt');
    c.globalCompositeOperation = 'source-over';
    line(c, s.points.slice(Math.max(0, i - 3), i + 5), s.width, s.color, end ? 'round' : 'butt');
  }

  const at = (x) => strands[x.a].points[x.i].map(Math.round);
  return {
    heights: strands.map((s) => s.height ?? null),
    /** Where the lead meets something: use these for `dips`. */
    leadCrossings: crossings
      .filter((x) => strands[x.a].lead || strands[x.b].lead)
      .map((x) => ({ strands: [x.a, x.b], at: at(x) })),
    /** Two strands at nearly the same height. Look at these at full size. */
    closeCalls: crossings
      .filter((x) => Math.abs(height(strands[x.a], x.i) - height(strands[x.b], x.j)) < 0.35)
      .map((x) => ({ strands: [x.a, x.b], at: at(x) }))
  };
};

/**
 * A block shape: { corners, color, seed, radius?, under? }.
 * Give only the important one an `under` colour: it gets the pale layer and the loose scribble.
 */
export const shapeBlocks = (blocks) =>
  blocks.map((b) => ({ ...b, points: block(b.corners, b.radius ?? 30, b.seed) }));

/** Clears room for blocks, so strands tuck in beneath them. */
export const clearFor = (c, shapes) => {
  c.globalCompositeOperation = 'destination-out';
  c.lineJoin = 'round';
  c.lineWidth = 18;
  for (const s of shapes) {
    trace(c, s.points, true);
    c.fill();
    c.stroke();
  }
  c.globalCompositeOperation = 'source-over';
};

export const drawBlocks = (sheet, shapes) => {
  sheet.flat((c) => {
    for (const s of shapes.filter((x) => x.under)) {
      c.fillStyle = s.under;
      trace(c, s.points, true);
      c.fill();
    }
  });
  sheet.grained((c) => {
    for (const s of shapes) {
      c.save();
      trace(c, s.points, true);
      if (s.under) {
        c.clip();
        line(c, scribbleOver(s), 25, s.color);
      } else {
        c.fillStyle = s.color;
        c.fill();
      }
      c.restore();
    }
  });
};

/** One loose stroke, back and forth, leaving uneven slivers of the pale layer. */
const scribbleOver = ({ points, seed }) => {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [x0, x1] = [Math.min(...xs) - 90, Math.max(...xs) + 90];
  const [y0, y1] = [Math.min(...ys) - 26, Math.max(...ys) + 26];
  const n = Math.round((x1 - x0) / 14);
  const zigzag = Array.from({ length: n }, (_, i) => [
    x0 + ((x1 - x0) * i) / n + (i % 2 ? 46 : -46) + ((i * i * 7) % 11) * 2.6,
    i % 2 ? y0 : y1
  ]);
  return wobble(zigzag, seed, 5, 126);
};
