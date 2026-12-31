# `@orvo/illustrations`

Draws Orvo's crayon artwork: blog covers, the waving hand and the ribbon. Every image is code, drawn on a browser canvas from hand-placed points. There is no image generation and nothing random, so the same scene always gives the same picture.

AI agents: read [AGENTS.md](AGENTS.md) before drawing anything.

## Commands

Run from the repository root:

```bash
# Preview every scene at http://127.0.0.1:4190
pnpm dev:illustrations

# Draw one scene into tools/illustrations/out
pnpm render:illustration why-orvo-now

# Draw it and replace the image the site uses
pnpm render:illustration why-orvo-now --publish

# Draw everything
pnpm render:illustration --all
```

Rendering needs a Chromium that Playwright can find. Install one with `pnpm --filter @orvo/illustrations exec playwright install chromium`, or point to your own: `CHROME_PATH=/usr/bin/google-chrome`.

## Output

Images are 2400 × 1260. Each render writes to `out/`, which git ignores:

- `<scene>.png` and `<scene>.webp`: the artwork. The site uses the WebP.
- `<scene>.check.png`: the picture at three sizes, with the lower half at full size. Look at this before publishing.
- `<scene>.report.json`: for woven scenes, where lines cross and how high each one sits.

## Scenes

| Scene           | Used for                                                            |
| --------------- | ------------------------------------------------------------------- |
| `why-orvo-now`  | Cover of "Software has never been easier to build…"                 |
| `slow-endpoint` | Cover of "How to set up OpenTelemetry in SvelteKit"                 |
| `wave`          | The launch image. It has no `output`, so it can't be published here |

## Layout

- `scenes/`: one file per picture. Start here.
- `lib/geometry.js`: curves, loops, blocks and the hand wobble.
- `lib/crayon.js`: the sheet, the grain, strokes, blocks and weaving.
- `lib/hand.js`: the waving hand.
- `lib/palette.js`: background washes and crayon colors.
- `lib/grain.png`: the crayon texture.

The website draws its own live ribbon and hand in `apps/site/src/lib/crayon`. Those are Svelte components for pages; this tool is for finished images. They share a look, not code.
