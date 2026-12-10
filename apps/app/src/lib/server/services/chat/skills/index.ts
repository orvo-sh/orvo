import visualization from "./visualization.md?raw";
import investigation from "./investigation.md?raw";
import dashboard from "./dashboard.md?raw";
import heartbeat from "./heartbeat.md?raw";
import alerts from "./alerts.md?raw";
import metrics from "./metrics.md?raw";

// Bundled, reviewed guidance only. Skill names never resolve filesystem paths
// or external URLs, and loading a skill does not grant additional capabilities.
const scoutSkills = [
  {
    name: "visualization" as const,
    surfaces: ["web"] as const,
    editor: null,
    title: "Visualization",
    description:
      "Mermaid diagrams that clarify relationships, sequences, and structure; load before authoring a diagram, only when a visual is useful.",
    version: 1,
    instructions: visualization,
  },
  {
    name: "investigation" as const,
    surfaces: ["web", "slack"] as const,
    editor: null,
    title: "Telemetry investigation",
    description:
      "Evidence-led, multi-step diagnosis of errors, latency, traces, dependencies, and incidents; skip for simple lookups.",
    version: 1,
    instructions: investigation,
  },
  {
    name: "dashboard" as const,
    surfaces: ["web"] as const,
    editor: "dashboard" as const,
    title: "Dashboard building",
    description:
      "Designing or substantially changing a dashboard in the connected live editor: query semantics, previews, layout, and saving.",
    version: 2,
    instructions: dashboard,
  },
  {
    name: "heartbeat" as const,
    surfaces: ["web", "slack"] as const,
    editor: null,
    title: "Heartbeat setup and diagnosis",
    description:
      "Creating heartbeat monitors, configuring schedules or notifications, and diagnosing missed check-ins; skip routine lookups, renames, and pause/resume.",
    version: 1,
    instructions: heartbeat,
  },
  {
    name: "alerts" as const,
    surfaces: ["web", "slack"] as const,
    editor: null,
    title: "Alert configuration and tuning",
    description:
      "Creating or substantially tuning alert conditions, windows, filters, and notifications, with the live rule editor when connected; skip simple lookups and toggles.",
    version: 1,
    instructions: alerts,
  },
  {
    name: "metrics" as const,
    surfaces: ["web", "slack"] as const,
    editor: null,
    title: "Metrics analysis",
    description:
      "Choosing aggregations, interpreting time series, or comparing trends with correct units, scope, windows, and missing-data semantics; skip simple lookups.",
    version: 1,
    instructions: metrics,
  },
];

const getScoutSkill = (name: unknown) =>
  scoutSkills.find((skill) => skill.name === name);

export { scoutSkills, getScoutSkill };
