import { statusSpecSchema } from "@repo/uptime-core";
import { z } from "zod";

const uptimeMonitorIdSchema = z.string().trim().min(1);

/** Kept in step with the uptime_monitor_interval_check constraint. */
const uptimeIntervals = [30, 60, 300, 600, 1800, 3600];

/** Monitors may only target public hosts: no localhost, private ranges or link-local addresses. */
const privateHostPattern =
  /^(localhost|.*\.localhost|.*\.local|.*\.internal|0\.|10\.|127\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|\[?::1\]?$|\[?f[cd][0-9a-f]{2}:|\[?fe80:)/iu;

const uptimeUrlSchema = z
  .url({ protocol: /^https?$/u })
  .max(2048)
  .refine(
    (value) => !privateHostPattern.test(new URL(value).hostname),
    "Use a public address. Private, local and internal hosts can't be monitored.",
  );

const uptimeMonitorFieldsSchema = z.object({
  name: z.string().trim().min(2).max(64),
  url: uptimeUrlSchema,
  method: z.enum(["GET", "HEAD", "POST"]).default("GET"),
  followRedirects: z.boolean().default(true),
  expectedStatus: z.array(statusSpecSchema).min(1).max(10).default(["200-299"]),
  keyword: z.string().trim().min(1).max(200).nullable().default(null),
  keywordMode: z.enum(["contains", "absent"]).default("contains"),
  intervalSeconds: z
    .number()
    .int()
    .refine(
      (value) => uptimeIntervals.includes(value),
      "Choose a supported check interval.",
    )
    .default(60),
  timeoutMs: z.number().int().min(1000).max(30_000).default(10_000),
  degradedAfterMs: z
    .number()
    .int()
    .min(100)
    .max(30_000)
    .nullable()
    .default(null),
  failuresToDown: z.number().int().min(1).max(10).default(2),
  successesToUp: z.number().int().min(1).max(10).default(2),
  destinationIds: z.array(uptimeMonitorIdSchema).max(20).default([]),
});

const createUptimeMonitorInputSchema = uptimeMonitorFieldsSchema;
const updateUptimeMonitorInputSchema = uptimeMonitorFieldsSchema.extend({
  id: uptimeMonitorIdSchema,
});
const getUptimeMonitorInputSchema = uptimeMonitorIdSchema;
const deleteUptimeMonitorInputSchema = uptimeMonitorIdSchema;
const toggleUptimeMonitorPausedInputSchema = uptimeMonitorIdSchema;

export {
  createUptimeMonitorInputSchema,
  deleteUptimeMonitorInputSchema,
  getUptimeMonitorInputSchema,
  toggleUptimeMonitorPausedInputSchema,
  updateUptimeMonitorInputSchema,
  uptimeIntervals,
  uptimeMonitorIdSchema,
};
