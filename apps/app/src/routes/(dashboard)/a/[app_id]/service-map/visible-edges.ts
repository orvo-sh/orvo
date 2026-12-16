import type { ServiceGraph } from "./types";

type ServiceEdge = ServiceGraph["edges"][number];

// An edge that went through a queue is drawn as publisher -> queue -> reader
// while the queue is shown, and as a direct edge (merged with any other traffic
// between the two services) when dependencies are hidden.
const getVisibleEdges = (
  edges: ServiceEdge[],
  visibleIds: Set<string>,
): ServiceEdge[] => {
  const merged = new Map<string, ServiceEdge>();
  for (const edge of edges) {
    if (!visibleIds.has(edge.source) || !visibleIds.has(edge.target)) continue;
    if (edge.via && visibleIds.has(edge.via)) continue;
    const key = `${edge.source}\u0000${edge.target}`;
    const existing = merged.get(key);
    const total = (existing?.total ?? 0) + edge.total;
    const errors = (existing?.errors ?? 0) + edge.errors;
    merged.set(key, {
      source: edge.source,
      target: edge.target,
      total,
      errors,
      errorRate: total > 0 ? errors / total : 0,
    });
  }
  return [...merged.values()];
};

export { getVisibleEdges };
