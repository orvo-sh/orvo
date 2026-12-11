import type { TracesService } from "$lib/server/services/traces";

type GraphResult = Awaited<ReturnType<TracesService["getServiceGraph"]>>;
type ServiceGraph = Extract<GraphResult, { success: true }>["data"];
type ServiceNode = ServiceGraph["nodes"][number];

type ServiceMapLayout = {
  positions: Record<string, { x: number; y: number }>;
  connections: Record<string, { x: number; y: number }[]>;
  width: number;
  height: number;
};

export type { ServiceGraph, ServiceNode, ServiceMapLayout };
