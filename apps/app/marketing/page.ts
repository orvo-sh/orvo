import cartlaneLogo from "./assets/cartlane-logo.jpeg";
import { dashboards } from "./fixtures";
const selected =
  dashboards.find(
    (d) =>
      d.slug === new URLSearchParams(window.location.search).get("dashboard"),
  ) ?? dashboards[0];
const scene = new URLSearchParams(window.location.search).get("scene");
const traceScene = scene === "trace" || scene === "trace-docs" || scene === "scout-docs";
const logsScene = scene === "logs-docs";
const scoutChatScene = scene === "scout-chat";
const page = {
  params: { app_id: "app_orvo" },
  url: new URL(
    scene === "service-map" || scene === "service-map-docs" ? "/a/app_orvo/service-map" : logsScene
      ? "/a/app_orvo/logs"
      : scoutChatScene
        ? "/a/app_orvo/chat"
        : traceScene
          ? "/a/app_orvo/traces/cartlane-checkout"
          : `/a/app_orvo/dashboards/${selected.slug}`,
    window.location.origin,
  ),
  data: {
    apps: [{ id: "app_orvo", name: "Cartlane", logo: cartlaneLogo }],
    currentApp: { id: "app_orvo" },
    dashboards: (traceScene || scoutChatScene ? dashboards.slice(0, 3) : dashboards).map((d) => ({
      id: d.slug,
      name: d.name,
      pinned: true,
    })),
  },
};
export { page };
