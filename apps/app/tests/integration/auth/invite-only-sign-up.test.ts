import { createAuth } from "$lib/server/auth";
import { InvitationService } from "$lib/server/services/invitation";
import { getDb, getDbClient, eq, type DB } from "@repo/db";
import { invitation, organization, user } from "@repo/db/schema";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import {
  applyPostgresMigrations,
  startPostgresContainer,
  stopPostgresContainer,
} from "../../helpers/postgres";
import { createTestLogger } from "../../helpers/logger";

vi.mock("$app/server", () => ({
  getRequestEvent: () => {
    throw new Error("No request event");
  },
}));

describe("invite-only sign-up", () => {
  let container: Awaited<ReturnType<typeof startPostgresContainer>>;
  let db: DB;
  const origin = "http://localhost:3000";

  const createInstance = (email: unknown) => {
    const invitations = new InvitationService(db, { inviteOnly: true });
    const auth = createAuth(
      db,
      createTestLogger() as never,
      email as never,
      null,
      {
        secret: "invite-only-test-secret-at-least-32-characters",
        baseUrl: origin,
        rateLimit: false,
        canSignUp: (input) => invitations.canSignUp(input),
      },
    );
    return (address: string, callbackURL = "/") =>
      auth.handler(
        new Request(`${origin}/api/auth/sign-up/email`, {
          method: "POST",
          headers: { "content-type": "application/json", origin },
          body: JSON.stringify({
            name: "Test",
            email: address,
            password: "VeryS3cure!",
            callbackURL,
          }),
        }),
      );
  };

  const invite = async (id: string, email: string, expiresInMs = 60_000) => {
    const [owner] = await db.select().from(user).limit(1);
    await db.insert(invitation).values({
      id,
      email,
      organizationId: "org_test",
      inviterId: owner!.id,
      role: "member",
      status: "pending",
      expiresAt: new Date(Date.now() + expiresInMs),
    } as never);
  };

  beforeAll(async () => {
    container = await startPostgresContainer();
    db = getDb(container.getConnectionUri());
    await applyPostgresMigrations(db);
    await db
      .insert(organization)
      .values({ id: "org_test", name: "Test", slug: "test" } as never);
  });

  afterAll(async () => {
    if (!container) return;
    await getDbClient(container.getConnectionUri()).end();
    await stopPostgresContainer(container);
  });

  test("without email, only the owner and invite-link holders get in", async () => {
    const signUp = createInstance(null);
    expect((await signUp("owner@example.com")).status).toBe(200);
    const owner = await db.query.user.findFirst({
      where: eq(user.email, "owner@example.com"),
    });
    expect(owner?.emailVerified).toBe(true);

    const refused = await signUp("stranger@example.com");
    expect(refused.status).toBe(403);
    expect((await refused.json()).code).toBe("INVITATION_REQUIRED");

    await invite("inv_guest", "guest@example.com");
    // Knowing an invited address is not enough, and a link only fits its address.
    expect((await signUp("guest@example.com")).status).toBe(403);
    expect(
      (await signUp("stranger@example.com", "/invite/inv_guest")).status,
    ).toBe(403);
    expect(
      (await signUp("guest@example.com", "/invite/inv_guest")).status,
    ).toBe(200);

    await invite("inv_old", "late@example.com", -1_000);
    expect((await signUp("late@example.com", "/invite/inv_old")).status).toBe(
      403,
    );
  });

  test("with email, an invited address signs up but still has to verify", async () => {
    const signUp = createInstance({
      sendEmail: vi.fn().mockResolvedValue("id"),
    });
    expect((await signUp("unknown@example.com")).status).toBe(403);
    await invite("inv_verified", "verify@example.com");
    expect((await signUp("verify@example.com")).status).toBe(200);
    const created = await db.query.user.findFirst({
      where: eq(user.email, "verify@example.com"),
    });
    expect(created?.emailVerified).toBe(false);
  });
});
