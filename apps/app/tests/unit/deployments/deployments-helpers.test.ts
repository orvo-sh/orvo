import {
  clusterDeploymentMarkers,
  type DeploymentMarker,
} from "$lib/deployments/cluster-markers";
import {
  buildCommitUrl,
  computeComparisonWindows,
} from "$lib/server/services/deployments/methods/shared";
import { buildDestination } from "$lib/server/services/scout-navigation/methods/destination";
import { navigationOutputSchema } from "$lib/server/services/scout-navigation/schema";
import { describe, expect, test } from "vitest";

describe("deployment helpers", () => {
  test("builds commit URLs for GitHub, GitLab, Bitbucket, and safe fallbacks", () => {
    expect(
      buildCommitUrl("https://github.com/acme/checkout.git", "9f82c1a4"),
    ).toBe("https://github.com/acme/checkout/commit/9f82c1a4");

    expect(
      buildCommitUrl("https://gitlab.com/acme/checkout/", "9f82c1a4"),
    ).toBe("https://gitlab.com/acme/checkout/-/commit/9f82c1a4");

    expect(
      buildCommitUrl("https://bitbucket.org/acme/checkout", "9f82c1a4"),
    ).toBe("https://bitbucket.org/acme/checkout/commits/9f82c1a4");

    expect(
      buildCommitUrl("https://git.internal.acme.com/team/repo", "9f82c1a4"),
    ).toBe("https://git.internal.acme.com/team/repo");

    expect(buildCommitUrl("https://github.com/acme/checkout", null)).toBe(
      "https://github.com/acme/checkout",
    );

    expect(buildCommitUrl("javascript:alert(1)", "abc")).toBeNull();
  });

  test("clamps comparison windows symmetrically for fresh deployments", () => {
    const deployedAt = new Date("2026-12-10T14:00:00Z");
    const freshNow = new Date("2026-12-10T14:12:00Z");

    const partial = computeComparisonWindows(deployedAt, "1h", freshNow);
    expect(partial.isPartialWindow).toBe(true);
    expect(partial.requestedWindowSeconds).toBe(3600);
    expect(partial.effectiveWindowSeconds).toBe(720);
    expect(partial.beforeStart.toISOString()).toBe("2026-12-10T13:48:00.000Z");
    expect(partial.afterEnd.toISOString()).toBe("2026-12-10T14:12:00.000Z");

    const settledNow = new Date("2026-12-10T16:00:00Z");
    const full = computeComparisonWindows(deployedAt, "1h", settledNow);
    expect(full.isPartialWindow).toBe(false);
    expect(full.effectiveWindowSeconds).toBe(3600);
    expect(full.beforeStart.toISOString()).toBe("2026-12-10T13:00:00.000Z");
    expect(full.afterEnd.toISOString()).toBe("2026-12-10T15:00:00.000Z");
  });

  test("clusters nearby chart markers and preserves highest-severity status", () => {
    const baseMarker = (
      id: string,
      minutes: number,
      status: DeploymentMarker["status"],
    ): DeploymentMarker => ({
      id,
      service: "checkout-api",
      environment: "production",
      version: `v${minutes}`,
      commitSha: null,
      commitMessage: null,
      repositoryUrl: null,
      author: null,
      authorAvatarUrl: null,
      status,
      deployedAt: new Date(Date.UTC(2026, 11, 10, 12, minutes, 0)),
      commitUrl: null,
    });

    const scale = (d: Date) =>
      ((d.getTime() - Date.UTC(2026, 11, 10, 12, 0, 0)) / 60_000) * 5;
    const clusters = clusterDeploymentMarkers(
      [
        baseMarker("dep_1", 10, "success"), // x=50
        baseMarker("dep_2", 12, "failed"), // x=60 (gap 10px -> clustered)
        baseMarker("dep_3", 30, "in_progress"), // x=150
        baseMarker("dep_4", 90, "success"), // x=450 (out of bounds for width 300)
      ],
      scale,
      300,
      12,
    );

    expect(clusters).toHaveLength(2);
    expect(clusters[0].deployments.map((d) => d.id)).toEqual([
      "dep_1",
      "dep_2",
    ]);
    expect(clusters[0].primaryStatus).toBe("failed");
    expect(clusters[1].deployments.map((d) => d.id)).toEqual(["dep_3"]);
    expect(clusters[1].primaryStatus).toBe("in_progress");
  });

  test("caps dense chart markers while retaining every deployment and failure status", () => {
    const markers: DeploymentMarker[] = Array.from(
      { length: 60 },
      (_, index) => ({
        id: `dep_${index}`,
        service: "checkout-api",
        environment: "production",
        version: `v${index}`,
        commitSha: null,
        commitMessage: null,
        repositoryUrl: null,
        author: null,
        authorAvatarUrl: null,
        commitUrl: null,
        status: index === 30 ? "failed" : "success",
        deployedAt: new Date(index * 1000),
      }),
    );
    for (const width of [160, 1200]) {
      const clusters = clusterDeploymentMarkers(
        markers,
        (date) => (date.getTime() / 59_000) * width,
        width,
      );
      expect(clusters.length).toBeLessThanOrEqual(
        Math.min(12, Math.floor(width / 32)),
      );
      expect(
        clusters.flatMap((cluster) =>
          cluster.deployments.map((marker) => marker.id),
        ),
      ).toEqual(markers.map((marker) => marker.id));
      expect(
        clusters.find((cluster) =>
          cluster.deployments.some((marker) => marker.id === "dep_30"),
        )?.primaryStatus,
      ).toBe("failed");
    }
  });

  test("builds filtered deployment URLs for natural-language Find navigation", () => {
    const result = buildDestination(
      navigationOutputSchema.parse({
        destination: "deployments",
        selection: "page",
        name: null,
        period: "last_7_days",
        start: null,
        end: null,
        filters: [
          { attribute: "service", operator: "eq", value: "checkout-api" },
          { attribute: "environment", operator: "eq", value: "production" },
          { attribute: "status", operator: "eq", value: "failed" },
        ],
        sort: "default",
        clarification: null,
      }),
      {
        appId: "app_123",
        timeZone: "UTC",
        now: new Date("2026-12-10T12:00:00Z"),
      },
    );

    expect(result.success).toBe(true);
    if (!result.success) return;
    const url = new URL(result.data.href, "http://localhost");
    expect(url.pathname).toBe("/a/app_123/deployments");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      service: "checkout-api",
      environment: "production",
      status: "failed",
      preset: "last_7_days",
    });
  });

  test("rejects invalid deployment status filter in Find navigation", () => {
    const result = buildDestination(
      navigationOutputSchema.parse({
        destination: "deployments",
        selection: "page",
        name: null,
        period: "none",
        start: null,
        end: null,
        filters: [{ attribute: "status", operator: "eq", value: "bogus" }],
        sort: "default",
        clarification: null,
      }),
      {
        appId: "app_123",
        timeZone: "UTC",
        now: new Date("2026-12-10T12:00:00Z"),
      },
    );

    expect(result.success).toBe(false);
  });
});
