import { HEIGHT, WIDTH, stroke } from '../lib/crayon.js';
import { through, wobble } from '../lib/geometry.js';
import { drawHand } from '../lib/hand.js';
import { crayon, wash } from '../lib/palette.js';

// The launch image: the hand pops up from behind the ribbon and says hi.
// The four-stripe ribbon is for launches, page tops and endings only.

// prettier-ignore
const stripes = [
  [-66, crayon.yellow],
  [0, crayon.orange],
  [66, crayon.lavender],
  [132, crayon.blue]
];
// Stripes are offset vertically, not outwards. That is what makes them bunch and fan in the loops.
const loop = (o) =>
  // prettier-ignore
  through(
    [[-160, 760 + o], [120, 900 + o], [330, 700 + o * 0.7], [230, 520 + o * 0.6], [70, 660 + o * 0.7], [330, 1010 + o], [820, 960 + o], [1130, 1085 + o * 0.8], [1500, 1010 + o], [1840, 700 + o * 0.7], [1700, 380 + o * 0.6], [1560, 560 + o * 0.7], [1830, 600 + o], [2080, 250 + o]],
    12
  );
const corner = (o) =>
  // prettier-ignore
  through(
    [[1180, -140 + o], [1300, 30 + o], [1520, 26 + o], [1500, -90 + o], [1370, 10 + o], [1640, 70 + o], [2080, -60 + o]],
    12
  );

export default {
  title: 'Waving hand',
  draw(sheet) {
    // The hand stops a hair above the top stripe, like the gaps between the stripes.
    const clip = new Path2D();
    clip.moveTo(0, 0);
    clip.lineTo(WIDTH, 0);
    for (const [x, y] of loop(-66).slice(60, 100).reverse()) clip.lineTo(x * 1.25, y * 1.25 - 76);
    clip.closePath();

    sheet.wash(wash.lavender);
    drawHand(sheet, {
      clip,
      place(c) {
        c.translate(1190, 566);
        c.rotate((9 * Math.PI) / 180);
        c.scale(1.04, 1.04);
      }
    });
    sheet.grained(
      (c) => {
        c.translate(0, -30);
        c.scale(1.25, 1.25);
        stripes.forEach(([o, color], i) => stroke(c, wobble(loop(o), i + 3, 3.4), 58, color));
        stripes.forEach(([o, color], i) =>
          stroke(c, wobble(corner(o * 0.62), i + 9, 2.6), 36, color)
        );
      },
      { scale: 1.25, y: -30 }
    );
  }
};
