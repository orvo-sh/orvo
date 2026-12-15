import { readable } from "svelte/store";

const FIXED_NOW_MS = Date.parse("2026-11-26T12:30:00Z");
const createNowStore = () => readable(FIXED_NOW_MS);

export { FIXED_NOW_MS, createNowStore };
