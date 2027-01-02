import type { DB } from "@repo/db";
import { createEnsureFirstOrganization } from "./methods/ensure-first-organization";
import { createGetOnboardingProgress } from "./methods/get-onboarding-progress";
import { createCompleteOnboardingMilestone } from "./methods/complete-onboarding-milestone";
import { completeOnboardingMilestoneInputSchema } from "./schema";
import { Instrument } from "$lib/instrumentation";
import type { Logger } from "@repo/logger";
import { z } from "zod";

@Instrument({ prefix: "onboarding" })
class OnboardingService {
  private logger: Logger;
  private ensureFirstOrganizationMethod: ReturnType<
    typeof createEnsureFirstOrganization
  >;
  private getOnboardingProgressMethod: ReturnType<
    typeof createGetOnboardingProgress
  >;
  private completeOnboardingMilestoneMethod: ReturnType<
    typeof createCompleteOnboardingMilestone
  >;

  constructor(db: DB, logger: Logger) {
    this.logger = logger.child("OnboardingService");
    this.ensureFirstOrganizationMethod = createEnsureFirstOrganization({
      db,
      logger: this.logger,
    });
    this.getOnboardingProgressMethod = createGetOnboardingProgress({
      db,
      logger: this.logger,
    });
    this.completeOnboardingMilestoneMethod = createCompleteOnboardingMilestone({
      db,
      logger: this.logger,
    });
  }

  async ensureFirstOrganization(context: { userId: string }) {
    return this.ensureFirstOrganizationMethod(context);
  }

  async getOnboardingProgress(context: { userId: string }) {
    return this.getOnboardingProgressMethod(context);
  }

  async completeOnboardingMilestone(
    input: z.input<typeof completeOnboardingMilestoneInputSchema>,
    context: { userId: string },
  ) {
    return this.completeOnboardingMilestoneMethod(input, context);
  }
}

export * from "./schema";
export { OnboardingService };
