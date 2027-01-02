import { clearFor, drawBlocks, shapeBlocks, weave } from '../lib/crayon.js';
import { arc } from '../lib/geometry.js';
import { crayon, wash } from '../lib/palette.js';

// "Software has never been easier to build. What about running it?"
// A small, simple stack above a much wider tangle. The red line can be followed all the way through.

// prettier-ignore
const strands = [
  {
    knots: [[940, 470], [905, 600], [838, 760], [880, 930], [930, 1085], [1020, 1170], [1190, 1175], [1310, 1110], [1390, 960], ...arc(1440, 772, 150, 140, 20, -265), [1590, 900], [1760, 1080], [1900, 1110]],
    width: 34, color: crayon.mustard, seed: 31, height: [5.521636437963535, 166.69848022342194]
  },
  {
    knots: [[1085, 470], [1100, 590], ...arc(1430, 810, 225, 200, -100, 80), [1210, 985], [1010, 1010], ...arc(800, 875, 128, 118, 80, 425), [720, 1075], [560, 1140]],
    width: 34, color: crayon.green, seed: 3, height: [1.8837078835300054, 237.7525435816642]
  },
  {
    knots: [[1010, 470], [990, 570], [800, 620], [560, 600], ...arc(520, 810, 190, 180, -100, -250), [760, 1060], [980, 800], [1180, 660], [1420, 570], ...arc(1700, 770, 190, 190, -90, 60), [1560, 1080], [1370, 1150]],
    width: 34, color: crayon.greenPale, seed: 8, height: [0.2097414797334932, 255.37679394918086]
  },
  {
    knots: [[1290, 470], [1300, 600], ...arc(1090, 810, 170, 160, -10, 240), [1130, 570], [1360, 700], [1540, 860], ...arc(1792, 960, 125, 120, 200, 10), [1947, 850], [1965, 745]],
    width: 34, color: crayon.pink, seed: 14, height: [4.681646342749664, 188.04202876621275]
  },
  {
    knots: [[1180, 470], [1160, 610], [960, 700], ...arc(790, 850, 220, 180, -85, -265), [1080, 1080], [1340, 1060], ...arc(1560, 810, 180, 185, 62, -258), [1790, 955], [2010, 880], [2115, 715], [2060, 565]],
    width: 48, color: crayon.tomato, seed: 21,
    lead: true, dips: [[858, 712, 80], [1290, 1078, 80], [1862, 926, 72]]
  }
];

// prettier-ignore
const blocks = [
  { corners: [[884, 346], [1118, 338], [1124, 512], [892, 518]], color: crayon.green, seed: 4 },
  { corners: [[1138, 344], [1358, 352], [1350, 516], [1136, 512]], color: crayon.tomato, under: crayon.tomatoPale, seed: 9 },
  { corners: [[996, 210], [1344, 196], [1348, 332], [1002, 328]], color: crayon.greenPale, seed: 17 },
  { corners: [[1172, 66], [1318, 48], [1334, 180], [1184, 192]], color: crayon.pink, seed: 12, radius: 32 }
];

// Drawn at full spread, then pulled in a little for air on every side. `dips` are already final positions.
const settle = ([x, y]) => [1200 + (x - 1225) * 0.95, 640 + (y - 608) * 0.95];

export default {
  title: 'Why Orvo, now',
  output: 'apps/site/static/blog/images/why-orvo-now.webp',
  draw(sheet) {
    const shapes = shapeBlocks(blocks.map((b) => ({ ...b, corners: b.corners.map(settle) })));
    let report;
    sheet.wash(wash.butterSoft);
    sheet.grained((c) => {
      report = weave(
        c,
        strands.map((s) => ({ ...s, knots: s.knots.map(settle) }))
      );
      clearFor(c, shapes);
    });
    drawBlocks(sheet, shapes);
    return report;
  }
};
