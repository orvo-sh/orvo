import { getDb, getDbClient, type DB } from "@repo/db";
import { member, organization, user } from "@repo/db/schema";
import { genId } from "@repo/utils";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createEnsureFirstOrganization } from "$lib/server/services/onboarding/methods/ensure-first-organization";
import { createTestLogger } from "../../helpers/logger";
import {
  applyPostgresMigrations,
  startPostgresContainer,
  stopPostgresContainer,
} from "../../helpers/postgres";

let container: Awaited<ReturnType<typeof startPostgresContainer>>;
let db: DB;
let ensure: ReturnType<typeof createEnsureFirstOrganization>;
beforeAll(async () => {
  container = await startPostgresContainer();
  db = getDb(container.getConnectionUri());
  await applyPostgresMigrations(db);
  ensure = createEnsureFirstOrganization({
    db,
    logger: createTestLogger() as never,
  });
});
afterAll(async () => {
  if (container) {
    await getDbClient(container.getConnectionUri()).end();
    await stopPostgresContainer(container);
  }
});

const createUser = async (name: string, emailVerified = true) => {
  const id = genId("usr");
  await db
    .insert(user)
    .values({ id, name, email: `${id}@onboarding.test`, emailVerified });
  return id;
};

test.each([
  ["  Jane   Doe  ", "Jane's Org"],
  ["James Smith", "James' Org"],
  ["CHRIS\tJones", "CHRIS' Org"],
  ["\nAlex\tSmith", "Alex's Org"],
  ["   ", "My Org"],
])("creates an owner organization for %j", async (name, expected) => {
  const userId = await createUser(name);
  const result = await ensure({ userId });
  expect(result).toMatchObject({ success: true, data: { created: true } });
  if (!result.success) throw new Error(result.error);
  const membership = await db.query.member.findFirst({
    where: eq(member.userId, userId),
    with: { organization: true },
  });
  expect(membership).toMatchObject({
    role: "owner",
    appAccessMode: "all",
    organization: { id: result.data.id, name: expected },
  });
});

test("concurrent setup and retries reuse one organization", async () => {
  const userId = await createUser("James Smith");
  const results = await Promise.all(
    Array.from({ length: 4 }, () => ensure({ userId })),
  );
  expect(results.every((result) => result.success)).toBe(true);
  expect(
    results.filter((result) => result.success && result.data.created),
  ).toHaveLength(1);
  expect(
    new Set(results.map((result) => result.success && result.data.id)).size,
  ).toBe(1);
  const memberships = await db.query.member.findMany({
    where: eq(member.userId, userId),
  });
  expect(memberships).toHaveLength(1);
  expect(await ensure({ userId })).toMatchObject({
    success: true,
    data: { id: memberships[0]!.organizationId, created: false },
  });
});

test("existing invited members do not receive a personal organization", async () => {
  const userId = await createUser("Invited User");
  const organizationId = genId("org");
  await db
    .insert(organization)
    .values({ id: organizationId, name: "Team", slug: organizationId });
  await db
    .insert(member)
    .values({
      id: genId("memb"),
      userId,
      organizationId,
      role: "member",
      createdAt: new Date(),
    });
  expect(await ensure({ userId })).toMatchObject({
    success: true,
    data: { id: null, created: false },
  });
  expect(
    await db.query.member.findMany({ where: eq(member.userId, userId) }),
  ).toHaveLength(1);
});

test("unverified users cannot provision an organization", async () => {
  const userId = await createUser("Unverified User", false);
  expect(await ensure({ userId })).toMatchObject({ success: false });
  expect(
    await db.query.member.findMany({ where: eq(member.userId, userId) }),
  ).toHaveLength(0);
});
