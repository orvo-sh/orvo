import { z } from "zod";
import { timeFilterSchema } from "$lib/core/time-filter";
import {
  dashboardDefinitionSchema,
  dashboardPanelSchema,
  dashboardTimeRanges,
} from "$lib/dashboards/schema";

const dashboardIdInputSchema = z.object({ id: z.string().min(1).max(100) });
const createDashboardInputSchema = dashboardDefinitionSchema.extend({
  isDraft: z.boolean().default(false),
});
const updateDashboardInputSchema = dashboardDefinitionSchema.extend({
  id: z.string().min(1).max(100),
  revision: z.number().int().positive(),
});
const pinDashboardInputSchema = dashboardIdInputSchema.extend({
  pinned: z.boolean(),
});
const dashboardPanelDataInputSchema = z.object({
  panel: dashboardPanelSchema,
  timeRange: z.enum(dashboardTimeRanges),
  time: timeFilterSchema.optional(),
  endAt: z.iso.datetime().optional(),
  fresh: z.boolean().optional(),
  live: z.boolean().optional(),
});
const dashboardPanelDataBatchInputSchema = z.object({
  panels: z.array(z.unknown()).min(1).max(4),
});

export {
  dashboardPanelDataBatchInputSchema,
  dashboardIdInputSchema,
  createDashboardInputSchema,
  updateDashboardInputSchema,
  pinDashboardInputSchema,
  dashboardPanelDataInputSchema,
};
