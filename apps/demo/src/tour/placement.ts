type Box = { x: number; y: number; width: number; height: number };
type Size = { width: number; height: number };
type Side = 'right' | 'left' | 'bottom' | 'top';

const GAP = 14;
const MARGIN = 12;

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(Math.max(min, max), value));

/** Puts the card beside the target without covering it, if any side has room. */
const placeCard = (target: Box, card: Size, viewport: Size, preferred: Side[] = []) => {
  const sides = [...preferred, 'right', 'left', 'bottom', 'top'] as Side[];
  const fits: Record<Side, boolean> = {
    right: target.x + target.width + GAP + card.width + MARGIN <= viewport.width,
    left: target.x - GAP - card.width - MARGIN >= 0,
    bottom: target.y + target.height + GAP + card.height + MARGIN <= viewport.height,
    top: target.y - GAP - card.height - MARGIN >= 0
  };
  const side = sides.find((candidate) => fits[candidate]);
  const alignX = clamp(target.x, MARGIN, viewport.width - card.width - MARGIN);
  const alignY = clamp(target.y, MARGIN, viewport.height - card.height - MARGIN);

  switch (side) {
    case 'right':
      return { x: target.x + target.width + GAP, y: alignY };
    case 'left':
      return { x: target.x - GAP - card.width, y: alignY };
    case 'bottom':
      return { x: alignX, y: target.y + target.height + GAP };
    case 'top':
      return { x: alignX, y: target.y - GAP - card.height };
    default:
      // The target fills the screen, so sit in its least important corner.
      return {
        x: viewport.width - card.width - MARGIN,
        y: viewport.height - card.height - MARGIN
      };
  }
};

/** On phones the card docks to whichever end leaves the target visible. */
const dockCard = (target: Box, card: Size, viewport: Size) => {
  const bottom = viewport.height - card.height - MARGIN;
  const coversTarget = target.y + target.height + GAP > bottom;
  const topIsClear = target.y >= MARGIN + card.height + GAP;
  return { x: MARGIN, y: coversTarget && topIsClear ? MARGIN : bottom };
};

export { dockCard, placeCard };
export type { Box, Side };
