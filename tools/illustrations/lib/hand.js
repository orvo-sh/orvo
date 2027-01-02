import { stroke } from './crayon.js';
import { through, toPath, wobble } from './geometry.js';
import { character, crayon } from './palette.js';

// Orvo's waving hand. About 640 wide and 860 tall around (0, 0). Move and scale it with `place`.
// prettier-ignore
const fingers = [
  { w: 80, p: [[-70, 90], [-124, -78], [-184, -262]] },
  { w: 84, p: [[-22, 70], [-36, -130], [-54, -346]] },
  { w: 82, p: [[34, 74], [62, -110], [96, -314]] },
  { w: 72, p: [[80, 110], [142, -26], [222, -184]] },
  { w: 86, p: [[-30, 250], [-138, 172], [-222, 92], [-296, 8]] }
];
// prettier-ignore
const palm = through(
  [[-104, 70], [-40, 44], [40, 46], [104, 84], [122, 170], [104, 264], [76, 330], [-54, 330], [-92, 262], [-112, 160], [-104, 70]],
  8
);
const wrist = through(
  [
    [12, 250],
    [10, 400],
    [-6, 560],
    [-30, 740]
  ],
  8
);
const scribble = Array.from({ length: 50 }, (_, i) => {
  const up = i % 2 ? 1 : -1;
  return [up * 300 + 10, -640 + i * 29 - up * 210 + ((i * 7) % 5) * 7];
});
const motion = (radius, from, to) =>
  Array.from({ length: 7 }, (_, i) => {
    const a = ((from + ((to - from) * i) / 6) * Math.PI) / 180;
    return [Math.cos(a) * radius, 160 + Math.sin(a) * radius];
  });
const EDGE = 26;

/** The whole silhouette, grown by `grow` on every side. */
const silhouette = (c, grow, color, seed, rough) => {
  stroke(c, wobble(wrist, seed + 9, rough), 156 + grow * 2, color, 'butt');
  const body = new Path2D(`${toPath(wobble(palm, seed, rough))} Z`);
  c.lineCap = 'round';
  c.lineWidth = Math.max(0.1, grow * 2);
  c.fillStyle = color;
  c.fill(body);
  c.stroke(body);
  fingers.forEach(({ w, p }, i) =>
    stroke(c, wobble(through(p, 8), seed + i * 5, rough), w + grow * 2, color)
  );
};

/** `place(c)` positions the hand. `clip` is an optional Path2D: the hand only shows inside it. */
export const drawHand = (sheet, { place, clip }) => {
  const ready = (draw) => (c) => {
    if (clip) c.clip(clip);
    place(c);
    draw(c);
  };
  sheet.flat(
    ready((c) => {
      silhouette(c, EDGE * 0.6, character.under, 2, 2);
      silhouette(c, 0, character.skin, 2, 2);
    })
  );
  sheet.grained(
    ready((c) => {
      silhouette(c, EDGE, character.outline, 2, 2);
      silhouette(c, EDGE - 1, character.outline, 31, 9);
    })
  );
  sheet.flat(ready((c) => silhouette(c, 0, character.skin, 2, 2)));
  sheet.grained(
    ready((c) => {
      stroke(c, wobble(scribble, 5, 7), 26, crayon.yellow);
      // Keep the scribble inside the hand.
      const mask = sheet.layer();
      place(mask);
      silhouette(mask, 1, '#fff', 2, 2);
      c.save();
      c.resetTransform();
      c.globalCompositeOperation = 'destination-in';
      c.drawImage(mask.canvas, 0, 0);
      c.restore();
      const mark = (p, w, seed) =>
        stroke(c, wobble(through(p, 10), seed, 2.4), w, character.outline);
      mark(
        [
          [-58, 128],
          [2, 168],
          [22, 236],
          [-4, 318]
        ],
        18,
        41
      );
      mark(motion(545, -46, -25), 27, 53);
      mark(motion(647, -49, -23), 27, 59);
      mark(motion(520, -158, -137), 27, 61);
      mark(motion(622, -160, -134), 27, 67);
    })
  );
};
