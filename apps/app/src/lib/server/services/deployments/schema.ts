import { z } from "zod";
import { timeFilterSchema } from "../shared/time-filter";

const deploymentStatusSchema = z.enum([
  "in_progress",
  "success",
  "failed",
  "rolled_back",
]);

const deploymentComparisonWindowSchema = z.enum([
  "15m",
  "30m",
  "1h",
  "6h",
  "24h",
]);

const listDeploymentsInputSchema = z.object({
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(100).default(25),
  service: z.string().trim().min(1).optional(),
  environment: z.string().trim().min(1).optional(),
  status: deploymentStatusSchema.optional(),
  time: timeFilterSchema.optional(),
});

const getDeploymentInputSchema = z.object({
  id: z.string().trim().min(1),
});

const getDeploymentMarkersInputSchema = z.object({
  time: timeFilterSchema,
  services: z.array(z.string().trim().min(1)).max(50).optional(),
  environments: z.array(z.string().trim().min(1)).max(50).optional(),
  limit: z.number().int().min(1).max(200).default(100),
});

const getDeploymentComparisonInputSchema = z.object({
  id: z.string().trim().min(1),
  window: deploymentComparisonWindowSchema.default("1h"),
});

const getRecentDeploymentsInputSchema = z.object({
  before: z.coerce.date(),
  windowMinutes: z.number().int().min(1).max(1440).default(120),
  services: z.array(z.string().trim().min(1)).max(50).optional(),
  limit: z.number().int().min(1).max(20).default(5),
});

export {
  deploymentComparisonWindowSchema,
  deploymentStatusSchema,
  getDeploymentComparisonInputSchema,
  getDeploymentInputSchema,
  getDeploymentMarkersInputSchema,
  getRecentDeploymentsInputSchema,
  listDeploymentsInputSchema,
};
