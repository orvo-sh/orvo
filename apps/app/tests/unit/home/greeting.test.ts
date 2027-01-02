import { describe, expect, it } from "vitest";
import {
  getHomeGreeting,
  greetings,
  incidentGreetings,
} from "../../../src/routes/(dashboard)/a/[app_id]/home/home-greeting";

const seeds = Array.from(
  { length: 60 },
  (_, index) => 1_798_761_600_000 + index,
);

describe("getHomeGreeting", () => {
  it("reaches every greeting", () => {
    expect(new Set(seeds.map((seed) => getHomeGreeting(seed, false)))).toEqual(
      new Set(greetings),
    );
  });

  it("only uses the calm greetings during an open incident", () => {
    expect(new Set(seeds.map((seed) => getHomeGreeting(seed, true)))).toEqual(
      new Set(incidentGreetings),
    );
  });
});
