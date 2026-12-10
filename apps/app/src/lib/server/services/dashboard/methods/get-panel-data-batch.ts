import { err } from "@repo/utils";
import { z } from "zod";
import type { createGetPanelData } from "./get-panel-data";
import {
  dashboardPanelDataBatchInputSchema,
  dashboardPanelDataInputSchema,
} from "../schema";

const createGetPanelDataBatch =
  ({ getPanelData }: { getPanelData: ReturnType<typeof createGetPanelData> }) =>
  async (
    input: z.input<typeof dashboardPanelDataBatchInputSchema>,
    context: { appId: string },
  ) => {
    const validated = dashboardPanelDataBatchInputSchema.safeParse(input);
    if (!validated.success) return [err("Invalid panel batch.")];
    return Promise.all(
      validated.data.panels.map((input) => {
        // An incomplete editor configuration must not fail other panels in its batch.
        const panel = dashboardPanelDataInputSchema.safeParse(input);
        return panel.success
          ? getPanelData(panel.data, context)
          : err("Invalid panel query.");
      }),
    );
  };

export { createGetPanelDataBatch };
