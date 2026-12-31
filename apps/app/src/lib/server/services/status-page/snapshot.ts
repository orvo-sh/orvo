import {
  type ComponentStatus,
  type StatusPageSnapshot,
  worstComponentStatus,
} from "@repo/uptime-core";

type PostStatus =
  | "investigating"
  | "identified"
  | "monitoring"
  | "resolved"
  | "scheduled"
  | "in_progress"
  | "completed";
type PostImpact = "none" | "minor" | "major" | "critical" | "maintenance";

type SnapshotInput = {
  page: {
    title: string;
    description: string | null;
    logoUrl: string | null;
    websiteUrl: string | null;
    theme: "auto" | "light" | "dark";
    accentColor: string | null;
    historyDays: number;
  };
  components: {
    id: string;
    publicKey: string;
    displayName: string;
    description: string | null;
    groupName: string | null;
    manualStatus: Exclude<ComponentStatus, "unknown">;
    monitor: {
      id: string;
      status: "pending" | "up" | "degraded" | "down";
      paused: boolean;
    } | null;
  }[];
  posts: {
    id: string;
    publicKey: string;
    kind: "incident" | "maintenance";
    title: string;
    status: PostStatus;
    impact: PostImpact;
    componentIds: string[];
    startsAt: Date | null;
    endsAt: Date | null;
    resolvedAt: Date | null;
    createdAt: Date;
    updates: { status: PostStatus; body: string; createdAt: Date }[];
  }[];
  /** Per monitor, per UTC day (YYYY-MM-DD): checks run and checks passed. */
  dailyChecks: Map<string, Map<string, { total: number; ok: number }>>;
  now: Date;
};

const RECENT_POSTS_MS = 14 * 24 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;

const impactStatus: Record<PostImpact, ComponentStatus | null> = {
  none: null,
  minor: "degraded",
  major: "partial_outage",
  critical: "major_outage",
  maintenance: "maintenance",
};

const monitorStatus = {
  pending: "unknown",
  up: "operational",
  degraded: "degraded",
  down: "major_outage",
} as const satisfies Record<string, ComponentStatus>;

const utcDay = (time: number) => new Date(time).toISOString().slice(0, 10);

const isPostOpen = (post: SnapshotInput["posts"][number]) =>
  post.resolvedAt === null &&
  post.status !== "resolved" &&
  post.status !== "completed";

/** Whether a post affects its components at `time`. */
const postActiveAt = (post: SnapshotInput["posts"][number], time: number) => {
  if (post.kind === "maintenance") {
    if (post.status === "completed") return false;
    if (post.status === "in_progress") return true;
    return (
      post.startsAt !== null &&
      post.endsAt !== null &&
      post.startsAt.getTime() <= time &&
      time < post.endsAt.getTime()
    );
  }
  return isPostOpen(post);
};

/** The window a post covered, for the daily history bars. */
const postSpan = (
  post: SnapshotInput["posts"][number],
  now: number,
): [number, number] => {
  const start =
    (post.kind === "maintenance" ? post.startsAt : null)?.getTime() ??
    post.createdAt.getTime();
  const end =
    post.resolvedAt?.getTime() ??
    (post.kind === "maintenance" ? post.endsAt?.getTime() : null) ??
    (isPostOpen(post) ? now : post.createdAt.getTime());
  return [start, Math.max(start, end)];
};

const round2 = (value: number) => Math.round(value * 100) / 100;

/** Builds the public snapshot. Pure: everything it needs comes in, nothing internal goes out. */
const buildStatusPageSnapshot = (input: SnapshotInput): StatusPageSnapshot => {
  const now = input.now.getTime();
  const firstDay =
    Date.UTC(
      input.now.getUTCFullYear(),
      input.now.getUTCMonth(),
      input.now.getUTCDate(),
    ) -
    (input.page.historyDays - 1) * DAY_MS;
  const days = Array.from({ length: input.page.historyDays }, (_, index) =>
    utcDay(firstDay + index * DAY_MS),
  );

  const components = input.components.map((component) => {
    const posts = input.posts.filter((post) =>
      post.componentIds.includes(component.id),
    );
    const monitored = component.monitor !== null && !component.monitor.paused;
    const base: ComponentStatus = monitored
      ? monitorStatus[component.monitor!.status]
      : component.manualStatus;
    const fromPosts = posts
      .filter((post) => postActiveAt(post, now))
      .map((post) => impactStatus[post.impact])
      .filter((status): status is ComponentStatus => status !== null);
    // Maintenance explains a monitor being down, so it wins over the monitor's own reading.
    const status =
      fromPosts.includes("maintenance") && base !== "operational"
        ? "maintenance"
        : worstComponentStatus([base, ...fromPosts]);

    const checks = component.monitor
      ? input.dailyChecks.get(component.monitor.id)
      : undefined;
    let total = 0;
    let passed = 0;
    const history = days.map((date) => {
      const day = checks?.get(date);
      if (day) {
        total += day.total;
        passed += day.ok;
      }
      const dayStart = Date.parse(`${date}T00:00:00Z`);
      const dayEnd = dayStart + DAY_MS;
      const dayStatuses = posts
        .filter((post) => {
          const [start, end] = postSpan(post, now);
          return start < dayEnd && end >= dayStart;
        })
        .map((post) => impactStatus[post.impact])
        .filter((value): value is ComponentStatus => value !== null);
      return {
        date,
        uptime:
          day && day.total > 0 ? round2((day.ok / day.total) * 100) : null,
        status:
          dayStatuses.length > 0 ? worstComponentStatus(dayStatuses) : null,
      };
    });

    return {
      key: component.publicKey,
      name: component.displayName,
      description: component.description,
      group: component.groupName,
      status,
      monitored,
      uptime: total > 0 ? round2((passed / total) * 100) : null,
      days: history,
    };
  });

  const componentNames = new Map(
    input.components.map((component) => [component.id, component.displayName]),
  );
  const posts = input.posts
    .filter(
      (post) =>
        isPostOpen(post) ||
        now - (post.resolvedAt ?? post.endsAt ?? post.createdAt).getTime() <=
          RECENT_POSTS_MS,
    )
    .toSorted((left, right) => {
      const openOrder = Number(isPostOpen(right)) - Number(isPostOpen(left));
      return openOrder !== 0
        ? openOrder
        : right.createdAt.getTime() - left.createdAt.getTime();
    })
    .slice(0, 50)
    .map((post) => ({
      key: post.publicKey,
      kind: post.kind,
      title: post.title,
      status: post.status,
      impact: post.impact,
      components: post.componentIds
        .map((id) => componentNames.get(id))
        .filter((name): name is string => name !== undefined),
      startsAt: post.startsAt?.toISOString() ?? null,
      endsAt: post.endsAt?.toISOString() ?? null,
      createdAt: post.createdAt.toISOString(),
      resolvedAt: post.resolvedAt?.toISOString() ?? null,
      updates: post.updates
        .toSorted(
          (left, right) => right.createdAt.getTime() - left.createdAt.getTime(),
        )
        .slice(0, 50)
        .map((update) => ({
          status: update.status,
          body: update.body,
          at: update.createdAt.toISOString(),
        })),
    }));

  return {
    version: 1,
    generatedAt: input.now.toISOString(),
    page: { ...input.page },
    components,
    posts,
  };
};

export { buildStatusPageSnapshot };
export type { SnapshotInput };
