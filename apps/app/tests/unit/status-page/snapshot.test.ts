import { statusPageSnapshotSchema } from "@repo/uptime-core";
import { describe, expect, it } from "vitest";

import {
  buildStatusPageSnapshot,
  type SnapshotInput,
} from "$lib/server/services/status-page/snapshot";

const now = new Date("2026-12-31T12:00:00Z");
const page: SnapshotInput["page"] = {
  title: "Acme status",
  description: null,
  logoUrl: null,
  websiteUrl: null,
  theme: "auto",
  accentColor: null,
  historyDays: 30,
};
const component = (
  overrides: Partial<SnapshotInput["components"][number]> = {},
): SnapshotInput["components"][number] => ({
  id: "spc_1",
  publicKey: "k1",
  displayName: "API",
  description: null,
  groupName: null,
  manualStatus: "operational",
  monitor: { id: "upm_1", status: "up", paused: false },
  ...overrides,
});
const post = (
  overrides: Partial<SnapshotInput["posts"][number]> = {},
): SnapshotInput["posts"][number] => ({
  id: "spp_1",
  publicKey: "p1",
  kind: "incident",
  title: "Elevated errors",
  status: "investigating",
  impact: "major",
  componentIds: ["spc_1"],
  startsAt: null,
  endsAt: null,
  resolvedAt: null,
  createdAt: new Date("2026-12-31T11:00:00Z"),
  updates: [
    {
      status: "investigating",
      body: "Looking into it.",
      createdAt: new Date("2026-12-31T11:00:00Z"),
    },
  ],
  ...overrides,
});

const build = (input: Partial<SnapshotInput>) =>
  buildStatusPageSnapshot({
    page,
    components: [],
    posts: [],
    dailyChecks: new Map(),
    now,
    ...input,
  });

describe("buildStatusPageSnapshot", () => {
  it("produces a valid public snapshot with no internal ids", () => {
    const snapshot = build({
      components: [component()],
      posts: [post()],
      dailyChecks: new Map([
        ["upm_1", new Map([["2026-12-31", { total: 100, ok: 99 }]])],
      ]),
    });
    expect(statusPageSnapshotSchema.safeParse(snapshot).success).toBe(true);
    expect(JSON.stringify(snapshot)).not.toMatch(/spc_|spp_|upm_/u);
    expect(snapshot.components[0]!.days).toHaveLength(30);
    expect(snapshot.components[0]!.uptime).toBe(99);
  });

  it("maps monitor states and lets open incidents make it worse", () => {
    const [down] = build({
      components: [
        component({ monitor: { id: "upm_1", status: "down", paused: false } }),
      ],
    }).components;
    expect(down!.status).toBe("major_outage");
    const [withPost] = build({
      components: [component()],
      posts: [post()],
    }).components;
    expect(withPost!.status).toBe("partial_outage");
    const [resolved] = build({
      components: [component()],
      posts: [
        post({
          status: "resolved",
          resolvedAt: new Date("2026-12-31T11:30:00Z"),
        }),
      ],
    }).components;
    expect(resolved!.status).toBe("operational");
  });

  it("shows maintenance over a monitor that is down during the window", () => {
    const [component1] = build({
      components: [
        component({ monitor: { id: "upm_1", status: "down", paused: false } }),
      ],
      posts: [
        post({
          kind: "maintenance",
          status: "scheduled",
          impact: "maintenance",
          startsAt: new Date("2026-12-31T11:30:00Z"),
          endsAt: new Date("2026-12-31T13:00:00Z"),
        }),
      ],
    }).components;
    expect(component1!.status).toBe("maintenance");
  });

  it("uses the manual status for paused monitors and manual components", () => {
    const [paused, manual] = build({
      components: [
        component({
          monitor: { id: "upm_1", status: "down", paused: true },
          manualStatus: "degraded",
        }),
        component({
          id: "spc_2",
          publicKey: "k2",
          monitor: null,
          manualStatus: "operational",
        }),
      ],
    }).components;
    expect(paused).toMatchObject({ status: "degraded", monitored: false });
    expect(manual).toMatchObject({
      status: "operational",
      monitored: false,
      uptime: null,
    });
  });

  it("drops posts resolved more than two weeks ago and keeps open ones first", () => {
    const snapshot = build({
      posts: [
        post({
          id: "a",
          publicKey: "old",
          status: "resolved",
          resolvedAt: new Date("2026-12-01T00:00:00Z"),
          createdAt: new Date("2026-11-30T00:00:00Z"),
        }),
        post({
          id: "b",
          publicKey: "recent",
          status: "resolved",
          resolvedAt: new Date("2026-12-30T00:00:00Z"),
          createdAt: new Date("2026-12-30T12:00:00Z"),
        }),
        post({
          id: "c",
          publicKey: "open",
          createdAt: new Date("2026-12-29T00:00:00Z"),
        }),
      ],
    });
    expect(snapshot.posts.map((item) => item.key)).toEqual(["open", "recent"]);
  });
});
