import { expect, test } from "vitest";
import { getVisibleEdges } from "../../../src/routes/(dashboard)/a/[app_id]/service-map/visible-edges";

const queue = "external:messaging:broker";
const edges = [
  { source: "api", target: queue, total: 4, errors: 0, errorRate: 0 },
  { source: queue, target: "worker", total: 3, errors: 1, errorRate: 1 / 3 },
  {
    source: "api",
    target: "worker",
    total: 3,
    errors: 1,
    errorRate: 1 / 3,
    via: queue,
  },
  // A synchronous call between the same services.
  { source: "api", target: "worker", total: 1, errors: 0, errorRate: 0 },
];

test("a shown queue sits on the path and replaces the direct link it carried", () => {
  expect(getVisibleEdges(edges, new Set(["api", "worker", queue]))).toEqual([
    { source: "api", target: queue, total: 4, errors: 0, errorRate: 0 },
    { source: queue, target: "worker", total: 3, errors: 1, errorRate: 1 / 3 },
    { source: "api", target: "worker", total: 1, errors: 0, errorRate: 0 },
  ]);
});

test("hiding dependencies collapses queue traffic into one direct link", () => {
  expect(getVisibleEdges(edges, new Set(["api", "worker"]))).toEqual([
    { source: "api", target: "worker", total: 4, errors: 1, errorRate: 0.25 },
  ]);
});
