import type { DB } from "@repo/db";
import { app } from "@repo/db/schema";
import { and, eq } from "drizzle-orm";
import { appAccessCondition } from "./shared";

const createCanAccessApp =
  ({ db }: { db: DB }) =>
  async (
    input: { id: string },
    context: { organizationId: string; userId: string },
  ) => {
    const [targetApp] = await db
      .select({ id: app.id })
      .from(app)
      .where(
        and(
          eq(app.id, input.id),
          eq(app.organizationId, context.organizationId),
          appAccessCondition(db, context),
        ),
      )
      .limit(1);
    return Boolean(targetApp);
  };

export { createCanAccessApp };
