type ManualStatus =
  | "operational"
  | "degraded"
  | "partial_outage"
  | "major_outage"
  | "maintenance";
type PostStatus =
  | "investigating"
  | "identified"
  | "monitoring"
  | "resolved"
  | "scheduled"
  | "in_progress"
  | "completed";
type PostImpact = "none" | "minor" | "major" | "critical" | "maintenance";

const componentStatusLabels: Record<ManualStatus, string> = {
  operational: "Operational",
  degraded: "Degraded performance",
  partial_outage: "Partial outage",
  major_outage: "Major outage",
  maintenance: "Under maintenance",
};

const postStatusLabels: Record<PostStatus, string> = {
  investigating: "Investigating",
  identified: "Identified",
  monitoring: "Monitoring",
  resolved: "Resolved",
  scheduled: "Scheduled",
  in_progress: "In progress",
  completed: "Completed",
};

const impactLabels: Record<PostImpact, string> = {
  none: "No impact",
  minor: "Minor (degraded)",
  major: "Major (partial outage)",
  critical: "Critical (major outage)",
  maintenance: "Maintenance",
};

const incidentStatuses: PostStatus[] = [
  "investigating",
  "identified",
  "monitoring",
  "resolved",
];
const maintenanceStatuses: PostStatus[] = [
  "scheduled",
  "in_progress",
  "completed",
];

export {
  componentStatusLabels,
  impactLabels,
  incidentStatuses,
  maintenanceStatuses,
  postStatusLabels,
};
export type { ManualStatus, PostImpact, PostStatus };
