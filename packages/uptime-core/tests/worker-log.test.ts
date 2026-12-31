import { describe, expect, it, vi } from "vitest";

import { createWorkerLogger, errorAttributes } from "../src/worker-log";

describe("createWorkerLogger", () => {
  it("writes one structured object with service and version", () => {
    const sink = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    createWorkerLogger({ service: "uptime-prober", version: "abc123", "cloud.region": "weur" }, sink).warn(
      "uptime-prober: tick",
      { checks: 4 },
    );
    expect(sink.warn).toHaveBeenCalledWith({
      message: "uptime-prober: tick",
      level: "warn",
      "service.name": "uptime-prober",
      "service.version": "abc123",
      "cloud.region": "weur",
      checks: 4,
    });
  });

  it("describes errors without stack traces", () => {
    expect(errorAttributes(new TypeError("fetch failed"))).toEqual({
      "error.type": "TypeError",
      "error.message": "fetch failed",
    });
  });
});
