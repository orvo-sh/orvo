import { readable } from "svelte/store";

// Keep saved absolute request ranges valid when this recorded session reloads.
const getRecordedTime = () => {
  const now = Math.floor(Date.now() / 60_000) * 60_000;
  try {
    const key = "orvo-demo-recorded-at-v1";
    const stored = Number(sessionStorage.getItem(key));
    if (Number.isFinite(stored) && stored > 0) return stored;
    sessionStorage.setItem(key, String(now));
  } catch {
    // Storage restrictions must not prevent independent sample exploration.
  }
  return now;
};
const DEMO_NOW_MS = getRecordedTime();
const DEMO_NOW_ISO = new Date(DEMO_NOW_MS).toISOString();
const createNowStore = () => readable(DEMO_NOW_MS);

export { createNowStore, DEMO_NOW_ISO, DEMO_NOW_MS };
