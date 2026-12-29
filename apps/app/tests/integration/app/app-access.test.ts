import { getDb, getDbClient, type DB } from "@repo/db";
import { member, memberAppAccess, user } from "@repo/db/schema";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createCanAccessApp } from "$lib/server/services/app/methods/can-access-app";
import { createGetApp } from "$lib/server/services/app/methods/get-app";
import { createUpdateApp } from "$lib/server/services/app/methods/update-app";
import { createOrganization, createApp } from "../../helpers/app-fixtures";
import {
  startPostgresContainer,
  applyPostgresMigrations,
  stopPostgresContainer,
} from "../../helpers/postgres";
import { createTestLogger } from "../../helpers/logger";

let container: Awaited<ReturnType<typeof startPostgresContainer>>;
let db: DB;
let appId: string;
let otherAppId: string;
let organizationId: string;
let otherOrganizationId: string;
beforeAll(async () => {
  container = await startPostgresContainer();
  db = getDb(container.getConnectionUri());
  await applyPostgresMigrations(db);
  organizationId = (await createOrganization(db)).id;
  otherOrganizationId = (await createOrganization(db)).id;
  appId = (await createApp(db, { organizationId })).id;
  otherAppId = (await createApp(db, { organizationId: otherOrganizationId }))
    .id;
  await db.insert(user).values(
    ["all", "selected", "outsider"].map((id) => ({
      id,
      name: id,
      email: `${id}@access.test`,
    })),
  );
  await db.insert(member).values([
    {
      id: "member_all",
      organizationId,
      userId: "all",
      role: "member",
      createdAt: new Date(),
      appAccessMode: "all",
    },
    {
      id: "member_selected",
      organizationId,
      userId: "selected",
      role: "member",
      createdAt: new Date(),
    },
  ]);
});
afterAll(async () => {
  if (container) {
    await getDbClient(container.getConnectionUri()).end();
    await stopPostgresContainer(container);
  }
});

test("enforces membership, explicit grants, tenant boundaries, and revocation in both access paths", async () => {
  const canAccess = createCanAccessApp({ db });
  const getApp = createGetApp({ db, logger: createTestLogger() as never });
  expect(
    await canAccess({ id: appId }, { organizationId, userId: "all" }),
  ).toBe(true);
  expect(
    await getApp({ id: appId }, { organizationId, userId: "all" }),
  ).toMatchObject({ success: true, data: { app: { id: appId } } });
  for (const userId of ["selected", "outsider"]) {
    expect(await canAccess({ id: appId }, { organizationId, userId })).toBe(
      false,
    );
    expect(
      await getApp({ id: appId }, { organizationId, userId }),
    ).toMatchObject({
      success: false,
      error: "You do not have access to this app.",
    });
  }
  await db
    .insert(memberAppAccess)
    .values({ memberId: "member_selected", appId });
  expect(
    await canAccess({ id: appId }, { organizationId, userId: "selected" }),
  ).toBe(true);
  expect(
    await getApp({ id: appId }, { organizationId, userId: "selected" }),
  ).toMatchObject({ success: true });
  expect(
    await canAccess({ id: otherAppId }, { organizationId, userId: "all" }),
  ).toBe(false);
  expect(
    await canAccess(
      { id: otherAppId },
      { organizationId: otherOrganizationId, userId: "all" },
    ),
  ).toBe(false);
  expect(
    await getApp({ id: otherAppId }, { organizationId, userId: "all" }),
  ).toMatchObject({ success: false, error: "App not found." });
  await db
    .delete(memberAppAccess)
    .where(
      and(
        eq(memberAppAccess.memberId, "member_selected"),
        eq(memberAppAccess.appId, appId),
      ),
    );
  expect(
    await canAccess({ id: appId }, { organizationId, userId: "selected" }),
  ).toBe(false);
  expect(
    await getApp({ id: appId }, { organizationId, userId: "selected" }),
  ).toMatchObject({ success: false });
  // Organization-only internal callers retain their existing behavior.
  expect(await getApp({ id: appId }, { organizationId })).toMatchObject({
    success: true,
  });
});

test("app updates require the same app grant as reads", async () => {
  const updateApp = createUpdateApp({
    db,
    logger: createTestLogger() as never,
  });
  const rename = (userId: string, name: string) =>
    updateApp({ id: appId, name }, { organizationId, userId });
  for (const userId of ["selected", "outsider"]) {
    expect(await rename(userId, `Renamed by ${userId}`)).toMatchObject({
      success: false,
      error: "App not found.",
    });
  }
  await db
    .insert(memberAppAccess)
    .values({ memberId: "member_selected", appId });
  expect(await rename("selected", "Renamed by grant")).toMatchObject({
    success: true,
    data: { app: { name: "Renamed by grant" } },
  });
});

test("app updates require the current grant and never modify an ungranted sibling", async () => {
  const sibling = await createApp(db, { organizationId });
  const update = createUpdateApp({ db, logger: createTestLogger() as never });
  const context = { organizationId, userId: "selected" };
  expect(
    (await update({ id: sibling.id, name: "Denied rename" }, context)).success,
  ).toBe(false);
  expect(
    (
      await db.query.app.findFirst({
        where: (table, { eq }) => eq(table.id, sibling.id),
      })
    )?.name,
  ).toBe(sibling.name);
  await db
    .insert(memberAppAccess)
    .values({ memberId: "member_selected", appId: sibling.id });
  expect(
    (await update({ id: sibling.id, name: "Allowed rename" }, context)).success,
  ).toBe(true);
  await db.delete(memberAppAccess).where(eq(memberAppAccess.appId, sibling.id));
  expect(
    (await update({ id: sibling.id, name: "Revoked rename" }, context)).success,
  ).toBe(false);
  expect(
    (
      await db.query.app.findFirst({
        where: (table, { eq }) => eq(table.id, sibling.id),
      })
    )?.name,
  ).toBe("Allowed rename");
});
