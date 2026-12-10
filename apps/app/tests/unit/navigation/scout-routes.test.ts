import {
  navigationOutputSchema,
  scoutPages,
  scoutRecordRoutes,
} from "$lib/server/services/scout-navigation/schema";
import {
  buildDestination,
  getCurrentView,
} from "$lib/server/services/scout-navigation/methods/destination";
import { readdirSync } from "node:fs";
import { basename, dirname } from "node:path";
import { expect, test } from "vitest";

test("every app page is covered by a Scout page or a record resolver", () => {
  const root = new URL(
    "../../../src/routes/(dashboard)/a/[app_id]/",
    import.meta.url,
  );
  const pages = readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((path) => basename(path) === "+page.svelte")
    .map(dirname);

  expect(
    [
      ...scoutPages.map(({ path }) => path),
      ...scoutRecordRoutes.map(({ route }) => route),
    ].sort(),
  ).toEqual(pages.sort());
});

test("yesterday ends at the user's midnight, not now", () => {
  const result = buildDestination(
    navigationOutputSchema.parse({
      destination: null,
      selection: "current",
      name: null,
      period: "yesterday",
      start: null,
      end: null,
      filters: [],
      sort: "default",
      clarification: null,
    }),
    {
      appId: "app_a",
      timeZone: "Africa/Harare",
      now: new Date("2026-12-05T12:00:00Z"),
      current: getCurrentView("/a/app_a/logs?live=true&sort=severity", "app_a"),
    },
  );
  if (!result.success) throw new Error(result.error);
  const params = new URL(result.data.href, "http://localhost").searchParams;
  expect(Object.fromEntries(params)).toEqual({
    start: "2026-12-03T22:00:00.000Z",
    end: "2026-12-04T22:00:00.000Z",
    sort: "severity",
  });
});
