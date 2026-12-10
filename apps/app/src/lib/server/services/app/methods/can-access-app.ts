import type { DB } from "@repo/db";
import { app } from "@repo/db/schema";
import { and, eq } from "drizzle-orm";
import { appAccessCondition } from "./shared";

const createCanAccessApp =
  (db: DB) =>
  async (input: { appId: string; organizationId: string; userId: string }) => {
    const [targetApp] = await db
      .select({ id: app.id })
      .from(app)
      .where(
        and(
          eq(app.id, input.appId),
          eq(app.organizationId, input.organizationId),
          appAccessCondition(db, input),
        ),
      )
      .limit(1);
    return Boolean(targetApp);
  };

export { createCanAccessApp };
