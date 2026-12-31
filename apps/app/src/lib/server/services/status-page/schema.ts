import {
  reservedStatusPageSlugs,
  statusPageSlugSchema,
} from "@repo/uptime-core";
import { z } from "zod";

const idSchema = z.string().trim().min(1);

const slugSchema = statusPageSlugSchema.refine(
  (slug) => !reservedStatusPageSlugs.has(slug),
  "That address is reserved. Choose another.",
);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => (value ? value : null));

const optionalUrl = (protocol: RegExp) =>
  z
    .union([z.literal(""), z.url({ protocol }).max(2048)])
    .nullish()
    .transform((value) => (value ? value : null));

const createStatusPageInputSchema = z.object({
  title: z.string().trim().min(2).max(120),
  slug: slugSchema,
});

const updateStatusPageInputSchema = z.object({
  id: idSchema,
  title: z.string().trim().min(2).max(120),
  slug: slugSchema,
  description: optionalText(500),
  logoUrl: optionalUrl(/^https$/u),
  websiteUrl: optionalUrl(/^https?$/u),
  theme: z.enum(["auto", "light", "dark"]),
  accentColor: z
    .union([
      z.literal(""),
      z.string().regex(/^#[0-9a-fA-F]{6}$/u, "Use a hex color like #2563eb."),
    ])
    .nullish()
    .transform((value) => (value ? value.toLowerCase() : null)),
  historyDays: z.union([z.literal(30), z.literal(60), z.literal(90)]),
});

const setStatusPageVisibilityInputSchema = z.object({
  id: idSchema,
  visibility: z.enum(["draft", "public"]),
});

const manualStatuses = [
  "operational",
  "degraded",
  "partial_outage",
  "major_outage",
  "maintenance",
] as const;

const saveStatusPageComponentsInputSchema = z.object({
  pageId: idSchema,
  components: z
    .array(
      z.object({
        /** Present for existing components; new ones have none. */
        id: idSchema.optional(),
        displayName: z.string().trim().min(1).max(120),
        description: optionalText(500),
        groupName: optionalText(120),
        monitorId: idSchema.nullable(),
        manualStatus: z.enum(manualStatuses).default("operational"),
      }),
    )
    .max(100),
});

const incidentStatuses = [
  "investigating",
  "identified",
  "monitoring",
  "resolved",
] as const;
const maintenanceStatuses = ["scheduled", "in_progress", "completed"] as const;

const createStatusPagePostInputSchema = z
  .object({
    pageId: idSchema,
    kind: z.enum(["incident", "maintenance"]),
    title: z.string().trim().min(2).max(200),
    status: z.enum([...incidentStatuses, ...maintenanceStatuses]),
    impact: z.enum(["none", "minor", "major", "critical", "maintenance"]),
    componentIds: z.array(idSchema).max(100).default([]),
    body: z.string().trim().min(1).max(10_000),
    startsAt: z.coerce.date().nullish(),
    endsAt: z.coerce.date().nullish(),
  })
  .superRefine((value, context) => {
    const allowed: readonly string[] =
      value.kind === "incident" ? incidentStatuses : maintenanceStatuses;
    if (!allowed.includes(value.status)) {
      context.addIssue({
        code: "custom",
        path: ["status"],
        message: "That status doesn't fit this kind of post.",
      });
    }
    if (value.kind === "maintenance" && (!value.startsAt || !value.endsAt)) {
      context.addIssue({
        code: "custom",
        path: ["startsAt"],
        message: "Maintenance needs a start and an end.",
      });
    }
    if (value.startsAt && value.endsAt && value.endsAt <= value.startsAt) {
      context.addIssue({
        code: "custom",
        path: ["endsAt"],
        message: "The end must be after the start.",
      });
    }
  });

const addStatusPagePostUpdateInputSchema = z.object({
  postId: idSchema,
  status: z.enum([...incidentStatuses, ...maintenanceStatuses]),
  body: z.string().trim().min(1).max(10_000),
});

/** Subdomains only: Cloudflare for SaaS can't serve an apex without a CNAME-flattening setup. */
const hostnameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(253)
  .regex(
    /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.){2,}[a-z]{2,63}$/u,
    "Enter a subdomain such as status.example.com.",
  );

const addStatusPageDomainInputSchema = z.object({
  pageId: idSchema,
  hostname: hostnameSchema,
});

export {
  addStatusPageDomainInputSchema,
  addStatusPagePostUpdateInputSchema,
  createStatusPageInputSchema,
  createStatusPagePostInputSchema,
  idSchema as statusPageIdSchema,
  incidentStatuses,
  maintenanceStatuses,
  manualStatuses,
  saveStatusPageComponentsInputSchema,
  setStatusPageVisibilityInputSchema,
  updateStatusPageInputSchema,
};
