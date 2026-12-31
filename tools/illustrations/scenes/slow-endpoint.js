import { stroke } from '../lib/crayon.js';
import { through, wobble } from '../lib/geometry.js';
import { crayon, wash } from '../lib/palette.js';

// "How to set up OpenTelemetry in SvelteKit": a request, and the child call that takes nearly all of it.
// An illustration, not a measured trace.

// Bars this wide are drawn small and scaled up, so the wobble stays slow and heavy.
const SCALE = 3;
const BAR = 46;
const STEM = 11;

const request = { from: 143, to: 651, y: 140, color: crayon.blue, seed: 12, bow: -3 };
const slow = { from: 190, to: 645, y: 209, color: crayon.orange, seed: 5, bow: 2.6 };
const small = { from: 237, to: 352, y: 278, color: crayon.blue, seed: 17, bow: -0.8 };

const body = ({ from, to, y, bow }) => {
  const a = from + BAR / 2;
  const b = to - BAR / 2;
  const at = (t) => a + (b - a) * t;
  return through(
    [
      [a, y - bow * 0.6],
      [at(0.3), y + bow],
      [at(0.62), y + bow * 0.2],
      [b, y - bow]
    ],
    14
  );
};
/** Grows out of the parent, turns, and runs in under the child's rounded end. */
const stem = (parent, { from, y }) => {
  const x = parent.from + BAR * 0.52;
  return through(
    [
      [x, parent.y],
      [x, y - 24],
      [x + 4, y - 7],
      [x + 20, y],
      [from + BAR / 2, y]
    ],
    8
  );
};
const scribble = ({ from, to, y }) =>
  Array.from({ length: 58 }, (_, i) => {
    const up = i % 2 ? 1 : -1;
    return [
      from - 50 + (i * (to - from + 100)) / 57 + up * 46 + ((i * i * 7) % 11) * 0.95,
      y - up * 33
    ];
  });

export default {
  title: 'How to set up OpenTelemetry in SvelteKit',
  output: 'apps/site/static/blog/images/sveltekit-opentelemetry-tracing.webp',
  draw(sheet) {
    const slowBody = wobble(body(slow), slow.seed, 1.5);
    sheet.wash(wash.powder);
    sheet.grained((c) => {
      c.scale(SCALE, SCALE);
      stroke(c, wobble(stem(slow, small), 26, 0.8), STEM, slow.color);
      stroke(c, wobble(stem(request, slow), 21, 0.8), STEM, request.color);
      stroke(c, wobble(body(request), request.seed, 1.5), BAR, request.color);
      stroke(c, wobble(body(small), small.seed, 1), BAR, small.color);
    });
    sheet.flat((c) => {
      c.scale(SCALE, SCALE);
      stroke(c, slowBody, BAR, wash.peach);
    });
    sheet.grained((c) => {
      c.scale(SCALE, SCALE);
      stroke(c, wobble(scribble(slow), 5, 1.6), 8.8, slow.color);
      c.globalCompositeOperation = 'destination-in';
      stroke(c, slowBody, BAR + 0.4 / SCALE, '#fff');
    });
  }
};
