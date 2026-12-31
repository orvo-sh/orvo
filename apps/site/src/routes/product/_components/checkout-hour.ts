/**
 * One example hour at the demo store, a value per minute from 14:00 to 15:00.
 * Payments v2.14.3 ships at 14:24 and is rolled back at 14:41. Every product page tells this story.
 */
const MINUTES = 61;
const SHIPPED = 24;
const ROLLED_BACK = 41;

const noise = (i: number, seed: number) =>
  Math.sin(i * 1.9 + seed) * 0.55 + Math.sin(i * 0.73 + seed * 3.1) * 0.45;

/** `usual` until the release, `broken` while it is live, then back down over a few minutes. */
const minuteByMinute = (usual: number, broken: number, jitter: number, seed: number) =>
  Array.from({ length: MINUTES }, (_, i) => {
    const up = Math.min(1, Math.max(0, (i - SHIPPED) / 2));
    const down = Math.min(1, Math.max(0, (i - ROLLED_BACK) / 3));
    const level = usual + (broken - usual) * up * (1 - down);
    return Math.max(0, level + noise(i, seed) * jitter * (1 + up * (1 - down)));
  });

const clock = (minute: number) =>
  `${14 + Math.floor(minute / 60)}:${String(Math.round(minute) % 60).padStart(2, '0')}`;

export { clock, minuteByMinute, MINUTES, ROLLED_BACK, SHIPPED };
