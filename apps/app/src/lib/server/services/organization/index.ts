import { createResumeDeletions } from "./methods/resume-deletions";
import { Instrument } from "$lib/instrumentation";
import type { z } from "zod";
import { createDeleteOrganization } from "./methods/delete-organization";
import { deleteOrganizationInputSchema } from "./schema";

@Instrument({ prefix: "organization" })
class OrganizationService {
  private resumeDeletionsMethod: ReturnType<typeof createResumeDeletions>;
  private deleteOrganizationMethod: ReturnType<typeof createDeleteOrganization>;

  constructor(dependencies: Parameters<typeof createDeleteOrganization>[0]) {
    this.deleteOrganizationMethod = createDeleteOrganization({
      ...dependencies,
      logger: dependencies.logger.child("OrganizationService"),
    });
    this.resumeDeletionsMethod = createResumeDeletions({
      ...dependencies,
      deleteOrganization: this.deleteOrganizationMethod,
    });
  }

  async resumeDeletions() {
    return this.resumeDeletionsMethod();
  }

  async deleteOrganization(
    input: z.input<typeof deleteOrganizationInputSchema>,
    context: { organizationId: string; userId: string; soleMemberOnly?: true },
  ) {
    return this.deleteOrganizationMethod(input, context);
  }
}

export * from "./schema";
export { OrganizationService };
