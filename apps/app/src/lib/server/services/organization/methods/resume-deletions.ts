import type { DB } from "@repo/db";
import { app, organization } from "@repo/db/schema";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import type { AppService } from "../../app";
import type { createDeleteOrganization } from "./delete-organization";

const createResumeDeletions =
  ({
    db,
    appService,
    deleteOrganization,
  }: {
    db: DB;
    appService: Pick<AppService, "deleteApp">;
    deleteOrganization: ReturnType<typeof createDeleteOrganization>;
  }) =>
  async () => {
    const organizations = await db.query.organization.findMany({
      where: isNotNull(organization.deletionRequestedAt),
      limit: 25,
      orderBy: organization.deletionRequestedAt,
    });
    for (const current of organizations) {
      if (current.deletionRequestedBy)
        await deleteOrganization(
          { name: current.name },
          {
            organizationId: current.id,
            userId: current.deletionRequestedBy,
          },
        );
    }
    const apps = await db
      .select({ app })
      .from(app)
      .innerJoin(organization, eq(organization.id, app.organizationId))
      .where(
        and(
          isNotNull(app.deletionRequestedAt),
          isNull(organization.deletionRequestedAt),
        ),
      )
      .orderBy(app.deletionRequestedAt)
      .limit(25);
    for (const { app: current } of apps) {
      if (current.deletionRequestedBy)
        await appService.deleteApp(current, {
          organizationId: current.organizationId,
          userId: current.deletionRequestedBy,
        });
    }
  };

export { createResumeDeletions };
