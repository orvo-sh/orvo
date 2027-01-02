import { readable } from "svelte/store";

const DEMO_NOW_MS = Math.floor(Date.now() / 60_000) * 60_000;
const DEMO_NOW_ISO = new Date(DEMO_NOW_MS).toISOString();
const createNowStore = () => readable(DEMO_NOW_MS);

export { createNowStore, DEMO_NOW_ISO, DEMO_NOW_MS };
