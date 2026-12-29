import { err } from "@repo/utils";
import type { createGetUsage } from "./get-usage";

const createCanStart =
  ({ getUsage }: { getUsage: ReturnType<typeof createGetUsage> }) =>
  async (context: { organizationId: string }) => {
    const usage = await getUsage(context);
    if (!usage.success) return usage;
    return usage.data.remainingCredits > 0 || usage.data.canUseOverage
      ? usage
      : err(
          "This organization has used its Scout credits for the current billing period.",
        );
  };

export { createCanStart };
