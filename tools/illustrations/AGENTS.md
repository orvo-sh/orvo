# Drawing for Orvo

How to make a cover that belongs with the others. Read this through once, then open the scene closest to what you need. The commands are in [README.md](README.md).

## The idea comes first

A cover is **one picture of one idea**: a calm pastel page, a few thick crayon marks, one clear subject.

1. Read the article. Write down the single tension or moment in it, in one sentence.
2. Find a shape that shows it without labels. "Easy to build, hard to run" became a small stack above a wide tangle. "One call takes all the time" became a short trace with one loud bar.
3. Name the subject in two words. If you can't, or if the image needs explaining, choose something simpler.

Avoid visual puns, layered metaphors, stickers, and icons enlarged to fill the canvas. Never merge the eye from the logo with other objects.

## Rules

- **No text, logos or labels**, unless the person asks for them.
- **No image generation.** Draw with this library.
- **Never draw Orvo's interface.** If a cover needs the product, use a real capture from `tools/screenshots`.
- **Never imply real data.** A drawn trace is an illustration, not a measurement. Don't suggest that Scout fixes things by itself or always finds the cause.
- **No** shading, perspective, neon, dark backgrounds, or gradients beyond the glow that `sheet.wash` adds.
- **Don't edit the approved scenes** to make a new picture. Copy one.

## Composition

- Keep at least 40% of the page empty. Most covers should be nearer 70%.
- Center the subject, or nearly, with clear space on every side. Let one element break the symmetry.
- Contrast sizes. The stack is small so that the tangle feels big.
- It has to read at 200 px wide, because that is how people see it in a feed.

## Color

- Pick a wash and marks that suit the article. Don't repeat the wash of a neighboring post, and don't fall back on blue and orange. Look at the blog index first.
- One or two crayon colors is the norm. Use more only when the lines must be told apart, as in `why-orvo-now`.
- The **strongest color goes on the one thing to notice**. Everything else is quieter or paler.
- Go easy on lavender. The person who approves these prefers other colors.
- The four-stripe ribbon is for launches, page tops and endings. Don't put it on articles.

## Marks

- Thick and round. Connecting lines are about 34 px, a line to follow about 48 px, bars about 138 px. Nothing thin.
- Slightly wrong on purpose: uneven corners, a small tilt, an overhang. No perfect circles or straight edges.
- Objects have no outline. Only characters, such as the hand, get the black double outline.
- The scribble, a pale layer with loose strokes over it, marks **the important part only**. Set `under` on one block, never on all of them.
- `sheet.grained` gives a layer the crayon texture. `sheet.flat` is for the pale layer under a scribble. Never texture the wash.
- For marks over about 100 px wide, draw small and scale up as `slow-endpoint` does, or pass `wobble` a longer `wave`. Otherwise the edges look nibbled.

## Making a new cover

1. Copy the closest scene in `scenes/` and name the file after the post's slug.
2. Set `output` to `apps/site/static/blog/images/<slug>.webp`.
3. Rough it in with a few shapes. Render, and **open the image**. Judge the composition before any detail.
4. Fix one thing at a time and look again. Expect several rounds; the first version is never the one.
5. Open `out/<scene>.check.png` and go over the full-size half for the problems below.
6. Show it to the person before using `--publish`.

The smallest scene that works:

```js
import { drawBlocks, shapeBlocks, stroke } from '../lib/crayon.js';
import { through, wobble } from '../lib/geometry.js';
import { crayon, wash } from '../lib/palette.js';

export default {
  title: 'Post title',
  output: 'apps/site/static/blog/images/post-slug.webp',
  draw(sheet) {
    sheet.wash(wash.mint);
    sheet.grained((c) => {
      const line = through([
        [1200, 620],
        [1180, 820],
        [1500, 930]
      ]);
      stroke(c, wobble(line, 7, 2.6, 150), 34, crayon.green);
    });
    drawBlocks(
      sheet,
      shapeBlocks([
        {
          corners: [
            [1040, 420],
            [1350, 408],
            [1358, 640],
            [1048, 650]
          ],
          color: crayon.pink,
          seed: 4
        }
      ])
    );
  }
};
```

The canvas is 2400 × 1260 with (0, 0) at the top left. `y` grows downwards, and `arc` angles run clockwise from the right. Change a `seed` to redraw the same shape with a different hand.

## Weaving lines

`weave` draws strands that pass over and under each other. Most of the time on a tangle goes here.

- **Build loops with `arc(...)`** inside `knots`, joined by a few loose points. Hand-placed points alone give kinks.
- **Cross steeply.** Lines that run side by side or barely touch look like mistakes. Move them apart, or make them cross properly.
- **Mark one strand `lead`.** It stays on top so the eye can follow it. Let it go under two or three times, or it looks pasted on. Take positions from `leadCrossings` in the report and add them to `dips` as `[x, y, radius]`.
- **A dip must cover one crossing only.** A radius of 70 to 80 suits most. Too small cuts the lead inside the other line; too large catches the next crossing.
- **`dips` are final positions.** In `why-orvo-now`, `knots` are moved by `settle` before drawing and `dips` are not.
- **Lock the result.** Without `height`, the order is searched for on every render, so moving one line can flip crossings elsewhere. When it looks right, copy `heights` from the report into the strands.
- **Unlock to rework.** After moving a line, remove `height` from every strand, render, check, then lock again.
- `closeCalls` lists crossings where two lines sit at nearly the same height. Check those at full size.

## What usually goes wrong

| You see                                     | Do this                                                         |
| ------------------------------------------- | --------------------------------------------------------------- |
| It looks like a creature, or has legs       | Bunch the strands where they start, and offset the stack        |
| A line changes color halfway                | Two strands run together. Move one away                         |
| A blunt end or a notch at a crossing        | Adjust that dip's position or radius, or separate the crossings |
| Ragged edges on a wide mark                 | Draw it small and scale up, or use a longer `wave`              |
| Evenly spaced slivers, like a barber's pole | Change the seed, or the spacing of the scribble                 |
| It looks busy when small                    | Remove a strand or a color before making anything thicker       |

## Before you say it's done

- The subject can be named in two words, and it reads at 200 px.
- The wash differs from the post beside it.
- One thing clearly stands out, and it is the right thing.
- You have looked at the full-size half of the check image, not only the thumbnail.
- The post has `coverAlt` that describes the picture, plus `coverWidth: 2400` and `coverHeight: 1260`.
- New scenes are listed in the README.
