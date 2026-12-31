import { member, user } from "@repo/db/schema";
import type { DB } from "@repo/db";
import { and, eq } from "drizzle-orm";

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

const formatEmailDate = (date: Date) =>
  `${date.toLocaleString("en-GB", {
    timeZone: "UTC",
    dateStyle: "long",
    timeStyle: "short",
  })} UTC`;

/** Who billing emails go to, and the billing page they link to. */
const getBillingEmailAudience = async (
  { db, appBaseUrl }: { db: DB; appBaseUrl: string },
  organizationId: string,
) => {
  const [app, owners] = await Promise.all([
    db.query.app.findFirst({
      where: (app, { eq }) => eq(app.organizationId, organizationId),
    }),
    db
      .select({ id: user.id, email: user.email })
      .from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .where(
        and(
          eq(member.organizationId, organizationId),
          eq(member.role, "owner"),
          eq(user.emailVerified, true),
        ),
      ),
  ]);
  return {
    owners,
    billingUrl: new URL(
      app ? `/a/${app.id}/settings/billing` : "/organizations/plan",
      appBaseUrl,
    ).toString(),
  };
};

const readBillingReturnUrl = (input: {
  appId: string;
  returnPath?: string;
  origin: string;
}) => {
  const url = new URL(
    input.returnPath ?? `/a/${input.appId}/settings/billing`,
    input.origin,
  );
  return url.origin === new URL(input.origin).origin &&
    (url.pathname === `/a/${input.appId}` ||
      url.pathname.startsWith(`/a/${input.appId}/`))
    ? url
    : null;
};

export {
  escapeHtml,
  formatEmailDate,
  getBillingEmailAudience,
  readBillingReturnUrl,
};
