import {
  IconActivityHeartbeat,
  IconAlertTriangle,
  IconChartBar,
  IconFlame,
  IconLayoutGrid,
  IconRocket,
  IconServer,
  IconSparkle,
  IconSphere2,
  IconTelescope,
  IconTerminal2,
  IconBroadcast,
  IconTopologyStar,
  IconWorldCheck
} from "@tabler/icons-svelte";

type NavigationGroup = {
  label: string;
  items: {
    href: string;
    label: string;
    icon: typeof IconLayoutGrid;
    shortcut?: string;
    submenu?: Array<{
      href: string;
      label: string;
    }>;
  }[];
};

const generateAppNavigationGroups = (appId: string, dashboards: { id: string; name: string; pinned: boolean }[] = []): NavigationGroup[] => {
  return [
    {
      label: "",
      items: [
        {
          href: `/a/${appId}/overview`,
          label: "Overview",
          icon: IconSphere2,
        },
        {
          href: `/a/${appId}/chat`,
          label: "Scout",
          icon: IconSparkle,
        },
        {
          href: `/a/${appId}/dashboards`,
          label: "Dashboards",
          icon: IconLayoutGrid,
          submenu: dashboards.filter((dashboard) => dashboard.pinned).toSorted((a, b) => a.name.localeCompare(b.name)).map((dashboard) => ({ href: `/a/${appId}/dashboards/${dashboard.id}`, label: dashboard.name })),
        },
        {
          href: `/a/${appId}/incidents`,
          label: "Incidents",
          icon: IconFlame,
        },
        {
          href: `/a/${appId}/service-map`,
          label: "Service map",
          icon: IconTopologyStar,
        },
      ],
    },
    {
      label: "Telemetry",
      items: [
        {
          href: `/a/${appId}/logs`,
          label: "Logs",
          icon: IconTerminal2,
        },
        {
          href: `/a/${appId}/traces`,
          label: "Traces",
          icon: IconTelescope,
        },
        {
          href: `/a/${appId}/metrics`,
          label: "Metrics",
          icon: IconChartBar,
        },
      ],
    },
    {
      label: "Monitoring",
      items: [
        {
          href: `/a/${appId}/hosts`,
          label: "Hosts",
          icon: IconServer,
        },
        {
          href: `/a/${appId}/heartbeats`,
          label: "Heartbeats",
          icon: IconActivityHeartbeat,
        },
        {
          href: `/a/${appId}/uptime`,
          label: "Uptime",
          icon: IconWorldCheck,
        },
        {
          href: `/a/${appId}/status-pages`,
          label: "Status pages",
          icon: IconBroadcast,
        },
        {
          href: `/a/${appId}/deployments`,
          label: "Deployments",
          icon: IconRocket,
        },
        {
          href: `/a/${appId}/alerts`,
          label: "Alerts",
          icon: IconAlertTriangle,
        },
      ],
    },
  ];
};

export { generateAppNavigationGroups };
