import { z } from "zod";

const completeOnboardingMilestoneInputSchema = z.object({
  milestone: z.enum(["first_alert_rule_created"]),
});

export { completeOnboardingMilestoneInputSchema };
