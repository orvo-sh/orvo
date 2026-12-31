type UptimeDisplayStatus = "pending" | "up" | "degraded" | "down" | "paused";

const uptimeStatusOf = (monitor: {
  isPaused: boolean;
  status: "pending" | "up" | "degraded" | "down";
}): UptimeDisplayStatus => (monitor.isPaused ? "paused" : monitor.status);

const uptimeStatusLabels: Record<UptimeDisplayStatus, string> = {
  pending: "Waiting for checks",
  up: "Up",
  degraded: "Degraded",
  down: "Down",
  paused: "Paused",
};

const uptimeStatusDot: Record<UptimeDisplayStatus, string> = {
  pending: "bg-muted-foreground/50",
  up: "bg-emerald-500",
  degraded: "bg-amber-500",
  down: "bg-destructive",
  paused: "bg-muted-foreground/50",
};

const uptimeRegionLabels: Record<string, string> = {
  weur: "Western Europe",
  enam: "Eastern North America",
  apac: "Asia Pacific",
};

export {
  uptimeRegionLabels,
  uptimeStatusDot,
  uptimeStatusLabels,
  uptimeStatusOf,
};
export type { UptimeDisplayStatus };
