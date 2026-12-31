import { z } from "zod";

/** Regions the Cloudflare prober runs in: Durable Object location hints, so each names a real place. */
const uptimeRegions = ["weur", "enam", "apac"] as const;

/** Why a check failed. A category only: response bodies and messages never leave the prober. */
const uptimeErrorCategories = [
  "timeout",
  "dns",
  "tls",
  "connect",
  "status",
  "keyword",
  "internal",
] as const;

/** One status code (`"204"`) or an inclusive range (`"200-299"`). */
const statusSpecSchema = z
  .string()
  .regex(/^[1-5]\d\d(-[1-5]\d\d)?$/u, "Use a status code like 200 or a range like 200-299.")
  .refine((spec) => {
    const [from, to] = spec.split("-").map(Number);
    return to === undefined || from! <= to;
  }, "A status range must go from low to high.");

/** What the prober needs to run one monitor, and nothing else (no names, owners or thresholds). */
const uptimeTargetSchema = z.object({
  id: z.string().min(1),
  revision: z.number().int().min(0),
  intervalSeconds: z.number().int().min(30).max(3600),
  timeoutMs: z.number().int().min(1000).max(30_000),
  request: z.object({
    method: z.enum(["GET", "HEAD", "POST"]),
    url: z.url({ protocol: /^https?$/u }),
    followRedirects: z.boolean(),
  }),
  expect: z.object({
    status: z.array(statusSpecSchema).min(1).max(10),
    keyword: z
      .object({
        text: z.string().min(1).max(200),
        mode: z.enum(["contains", "absent"]),
      })
      .nullable(),
  }),
});

const uptimeTargetsResponseSchema = z.object({
  generatedAt: z.iso.datetime(),
  targets: z.array(uptimeTargetSchema),
});

const uptimeCheckResultSchema = z.object({
  monitorId: z.string().min(1),
  revision: z.number().int().min(0),
  scheduledAt: z.iso.datetime(),
  startedAt: z.iso.datetime(),
  ok: z.boolean(),
  statusCode: z.number().int().min(100).max(599).nullable(),
  durationMs: z.number().int().min(0),
  error: z.enum(uptimeErrorCategories).nullable(),
  attempts: z.number().int().min(1).max(2),
  redirects: z.number().int().min(0),
  bytes: z.number().int().min(0),
});

const uptimeResultsBatchSchema = z.object({
  /** A Durable Object location hint on Cloudflare, or any short name for a self-hosted prober. */
  region: z.string().regex(/^[a-z0-9-]{2,32}$/u),
  /** The Cloudflare data center (or host name) that actually ran the checks, e.g. `FRA`. */
  colo: z.string().min(1).max(64),
  proberVersion: z.string().min(1).max(64),
  results: z.array(uptimeCheckResultSchema).max(1000),
});

type UptimeRegion = (typeof uptimeRegions)[number];
type UptimeErrorCategory = (typeof uptimeErrorCategories)[number];
type UptimeTarget = z.infer<typeof uptimeTargetSchema>;
type UptimeTargetsResponse = z.infer<typeof uptimeTargetsResponseSchema>;
type UptimeCheckResult = z.infer<typeof uptimeCheckResultSchema>;
type UptimeResultsBatch = z.infer<typeof uptimeResultsBatchSchema>;

export {
  statusSpecSchema,
  uptimeCheckResultSchema,
  uptimeErrorCategories,
  uptimeRegions,
  uptimeResultsBatchSchema,
  uptimeTargetSchema,
  uptimeTargetsResponseSchema,
};
export type {
  UptimeCheckResult,
  UptimeErrorCategory,
  UptimeRegion,
  UptimeResultsBatch,
  UptimeTarget,
  UptimeTargetsResponse,
};
