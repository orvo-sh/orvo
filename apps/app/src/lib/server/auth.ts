import { getRequestEvent } from "$app/server";
import {
  getOAuthProviderState,
  oauthProvider,
} from "@better-auth/oauth-provider";
import { stripe as stripePlugin } from "@better-auth/stripe";
import { emailOTP, jwt, organization } from "better-auth/plugins";
import { and, eq, inArray, sql, type DB } from "@repo/db";
import * as dbSchema from "@repo/db/schema";
import { genId } from "@repo/utils";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { sveltekitCookies } from "better-auth/svelte-kit";
import Stripe from "stripe";

import type { Logger } from "@repo/logger";
import type { Email } from "./email";
import { BillingService } from "./services/billing";
import type { InvitationService } from "./services/invitation";
import type { OrganizationService } from "./services/organization";

const getInvitationIdFromPath = (path: string) => {
  const id = /^\/invite\/([^/?#]+)/u.exec(path)?.[1];
  return id ? decodeURIComponent(id) : null;
};

const mcpScopes = ["openid", "offline_access", "mcp:read"] as const;

const createAuth = (
  db: DB,
  logger: Logger,
  email: Nullable<Email>,
  billingService: Nullable<BillingService>,
  config: {
    secret: string;
    baseUrl: string;
    rateLimit: boolean;
    canSignUp?: InvitationService["canSignUp"];
    deleteSoleOrganization?: OrganizationService["deleteOrganization"];
    github?: {
      clientId: string;
      clientSecret: string;
    };
    stripe?: {
      client: Stripe;
      webhookSecret: string;
      proPriceId: string;
      ingestOveragePriceId: string;
      scoutOveragePriceId: string;
      trialDays: number;
    };
  },
) => {
  logger = logger.child("AuthService");
  return betterAuth({
    baseURL: config.baseUrl,
    trustedOrigins: [config.baseUrl],
    secret: config.secret,
    rateLimit: {
      enabled: config.rateLimit,
      customRules: {
        "/request-password-reset": {
          window: 60,
          max: 3,
        },
        "/email-otp/send-verification-otp": {
          window: 120,
          max: 1,
        },
      },
    },
    advanced: {
      database: {
        generateId: ({ model }) => {
          const pre =
            (
              {
                account: "acct",
                session: "sess",
                user: "usr",
                verification: "vrfy",
                organization: "org",
                member: "memb",
                invitation: "inv",
                "rate-limit": "rlmt",
                subscription: "sub",
                oauthClient: "oauthc",
                oauthAccessToken: "oauthat",
                oauthRefreshToken: "oauthrt",
                oauthConsent: "oauthcn",
                oauthClientResource: "oauthcr",
                oauthResource: "oauthr",
              } as Record<string, string>
            )[model] ?? "auth";
          return genId(pre);
        },
      },
    },
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: dbSchema,
      camelCase: true,
    }),
    databaseHooks: {
      user: {
        create: {
          before: async (user, context) => {
            const callbackUrl: unknown = context?.body?.callbackURL;
            const allowed = await config.canSignUp?.({
              email: user.email,
              // Without email there is no proof of address, so the invitation link is it.
              emailProven: user.emailVerified || email !== null,
              invitationId:
                typeof callbackUrl === "string"
                  ? getInvitationIdFromPath(callbackUrl)
                  : null,
            });
            if (allowed === false) {
              throw new APIError("FORBIDDEN", {
                code: "INVITATION_REQUIRED",
                message: "You need an invitation to join this Orvo instance.",
              });
            }
            return email ? undefined : { data: { emailVerified: true } };
          },
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: email
        ? async ({ user, url }) => {
            void email
              .sendEmail({
                to: user.email,
                subject: "Reset your password",
                template: "reset-password",
                props: {
                  resetUrl: url
                    .replaceAll("&", "&amp;")
                    .replaceAll('"', "&quot;")
                    .replaceAll("<", "&lt;")
                    .replaceAll(">", "&gt;"),
                },
              })
              .catch((error) => {
                logger.error(
                  "sendResetPassword: failed to send password reset email",
                  error as Error,
                );
              });
          }
        : undefined,
    },
    user: {
      deleteUser: {
        enabled: true,
        beforeDelete: async (user) => {
          const soleOrganizationRows = await db
            .select({ organizationId: dbSchema.member.organizationId })
            .from(dbSchema.member)
            .groupBy(dbSchema.member.organizationId)
            .having(
              sql`count(*) = 1 and max(${dbSchema.member.userId}) = ${user.id}`,
            );

          if (!soleOrganizationRows.length) return;

          const lookup = await db
            .select({
              id: dbSchema.organization.id,
              name: dbSchema.organization.name,
            })
            .from(dbSchema.organization)
            .where(
              inArray(
                dbSchema.organization.id,
                soleOrganizationRows.map(
                  ({ organizationId }) => organizationId,
                ),
              ),
            );

          for (const org of lookup) {
            const deleted = await config.deleteSoleOrganization?.(
              { name: org.name },
              { organizationId: org.id, userId: user.id, soleMemberOnly: true },
            );
            if (!deleted?.success) {
              throw new APIError("BAD_REQUEST", {
                message:
                  deleted?.error ??
                  "Could not delete your organization before removing your account.",
              });
            }
          }
        },
      },
    },
    emailVerification:
      email != null
        ? {
            sendOnSignUp: true,
            autoSignInAfterVerification: true,
          }
        : undefined,
    socialProviders: config.github
      ? {
          github: {
            clientId: config.github.clientId,
            clientSecret: config.github.clientSecret,
          },
        }
      : undefined,
    plugins: [
      email !== null
        ? emailOTP({
            overrideDefaultEmailVerification: true,
            sendVerificationOTP: async ({ email: emailAddr, otp, type }) => {
              try {
                switch (type) {
                  case "email-verification":
                    await email?.sendEmail({
                      to: emailAddr,
                      subject: "Verify your email",
                      template: "otp",
                      props: {
                        code: otp,
                        purpose: "sign-up",
                      },
                    });
                    break;
                }
              } catch (error) {
                logger.error(
                  "sendVerificationOTP: failed to send verification otp",
                  error as Error,
                );
              }
            },
          })
        : undefined,
      organization({
        // Organization deletion must use the app cleanup service.
        disableOrganizationDeletion: true,
        sendInvitationEmail: async ({
          id,
          email: inviteeEmail,
          organization,
          inviter,
        }) => {
          if (!email) return;
          await email.sendEmail({
            to: inviteeEmail,
            subject: `You're invited to ${organization.name} on Orvo`,
            template: "invitation",
            props: {
              inviterName: inviter.user.name,
              organizationName: organization.name,
              invitationUrl: new URL(
                `/invite/${id}`,
                config.baseUrl,
              ).toString(),
            },
          });
        },
        organizationHooks: {
          // Ordinary membership creation explicitly grants full app access.
          beforeAddMember: async () => ({ data: { appAccessMode: "all" } }),
          beforeCreateInvitation: async ({ invitation }) => {
            const appAccessMode =
              invitation.appAccessMode === "selected" ? "selected" : "all";
            let appIds: string[] = [];
            try {
              const parsed = JSON.parse(invitation.appIds ?? "[]");
              if (
                Array.isArray(parsed) &&
                parsed.every((id) => typeof id === "string")
              ) {
                appIds = [...new Set(parsed)];
              }
            } catch {
              throw new APIError("BAD_REQUEST", {
                message: "Invalid app access selection.",
              });
            }

            if (appAccessMode === "selected") {
              const matchingApps = appIds.length
                ? await db
                    .select({ id: dbSchema.app.id })
                    .from(dbSchema.app)
                    .where(
                      and(
                        eq(
                          dbSchema.app.organizationId,
                          invitation.organizationId,
                        ),
                        inArray(dbSchema.app.id, appIds),
                      ),
                    )
                : [];
              if (
                matchingApps.length !== appIds.length ||
                appIds.length === 0
              ) {
                throw new APIError("BAD_REQUEST", {
                  message: "Choose one or more apps from this organization.",
                });
              }
            } else {
              appIds = [];
            }

            return { data: { appAccessMode, appIds: JSON.stringify(appIds) } };
          },
          afterAcceptInvitation: async ({
            invitation,
            member: acceptedMember,
          }) => {
            const mode =
              invitation.appAccessMode === "all" ? "all" : "selected";
            let appIds: string[] = [];
            try {
              const parsed = JSON.parse(invitation.appIds ?? "[]");
              if (
                Array.isArray(parsed) &&
                parsed.every((id) => typeof id === "string")
              ) {
                appIds = [...new Set(parsed)];
              }
            } catch {
              throw new Error(
                "The invitation contains invalid app access data.",
              );
            }
            // New invite memberships have no grants until these writes commit.
            await db.transaction(async (tx) => {
              await tx
                .update(dbSchema.member)
                .set({ appAccessMode: mode })
                .where(eq(dbSchema.member.id, acceptedMember.id));
              if (mode === "selected" && appIds.length > 0) {
                const validApps = await tx
                  .select({ id: dbSchema.app.id })
                  .from(dbSchema.app)
                  .where(
                    and(
                      eq(
                        dbSchema.app.organizationId,
                        invitation.organizationId,
                      ),
                      inArray(dbSchema.app.id, appIds),
                    ),
                  );
                await tx
                  .insert(dbSchema.memberAppAccess)
                  .values(
                    validApps.map(({ id }) => ({
                      memberId: acceptedMember.id,
                      appId: id,
                    })),
                  )
                  .onConflictDoNothing();
              }
            });
          },
        },
        schema: {
          organization: {
            additionalFields: {
              billingPlan: {
                type: "string",
                required: false,
                input: false,
              },
              billingStatus: {
                type: "string",
                required: false,
                input: false,
              },
            },
          },
          member: {
            additionalFields: {
              appAccessMode: {
                type: "string",
                required: false,
                input: false,
                defaultValue: "selected",
              },
            },
          },
          invitation: {
            additionalFields: {
              appAccessMode: {
                type: "string",
                required: false,
                input: true,
                defaultValue: "all",
              },
              appIds: {
                type: "string",
                required: false,
                input: true,
                defaultValue: "[]",
              },
            },
          },
        },
      }),
      config.stripe && billingService
        ? stripePlugin({
            stripeClient: config.stripe.client,
            stripeWebhookSecret: config.stripe.webhookSecret,
            createCustomerOnSignUp: false,
            subscription: {
              enabled: true,
              plans: [
                {
                  name: "pro",
                  priceId: config.stripe.proPriceId,
                  freeTrial: { days: config.stripe.trialDays },
                },
              ],
              authorizeReference: async ({ user, referenceId }) => {
                if (!referenceId) return false;

                const currentMember = await db.query.member.findFirst({
                  where: and(
                    eq(dbSchema.member.organizationId, referenceId),
                    eq(dbSchema.member.userId, user.id),
                  ),
                });

                return currentMember?.role === "owner";
              },
              getCheckoutSessionParams: async ({ user, subscription }) => ({
                params: {
                  managed_payments: { enabled: true },
                  payment_method_collection: "if_required",
                  customer_email: user.email,
                },
                options: {
                  idempotencyKey: `orvo-subscription-checkout-managed-${subscription.id}`,
                },
              }),
              onSubscriptionCreated: async ({ subscription }) =>
                void (await billingService.onSubscriptionCreated(subscription)),
              onSubscriptionComplete: async ({ subscription }) =>
                void (await billingService.onSubscriptionCreated(subscription)),
              onSubscriptionUpdate: async ({ subscription }) =>
                void (await billingService.onSubscriptionCreated(subscription)),
              onSubscriptionDeleted: async ({ subscription }) =>
                await billingService.onSubscriptionDeleted({
                  organizationId: subscription.referenceId,
                }),
            },
            onEvent: async (event) => {
              if (
                event.type !== "customer.subscription.created" &&
                event.type !== "customer.subscription.updated" &&
                event.type !== "checkout.session.completed"
              ) {
                return;
              }

              const organizationId = event.data.object.metadata?.referenceId;
              if (!organizationId) return;

              await billingService.reconcileSubscriptions({ organizationId });
            },
            organization: {
              enabled: true,
            },
          })
        : undefined,
      jwt(),
      oauthProvider({
        loginPage: "/sign-in",
        consentPage: "/oauth/authorize",
        validAudiences: [`${config.baseUrl}/api/mcp`],
        resources: [`${config.baseUrl}/api/mcp`],
        enforcePerClientResources: false,
        allowDynamicClientRegistration: true,
        clientRegistrationDefaultApplicationType: "infer",
        allowUnauthenticatedClientRegistration: true,
        silenceWarnings: {
          oauthAuthServerConfig: true,
          openidConfig: true,
        },
        scopes: [...mcpScopes],
        clientRegistrationDefaultScopes: [...mcpScopes],
        clientRegistrationAllowedScopes: [...mcpScopes],
        postLogin: {
          page: "/oauth/authorize",
          shouldRedirect: async () => false,
          consentReferenceId: async ({ user }) => {
            if (!user) return undefined;

            const oauthQuery = (await getOAuthProviderState())?.query;
            const clientId = oauthQuery
              ? new URLSearchParams(oauthQuery).get("client_id")
              : null;
            if (!clientId) return undefined;

            return (
              await db.query.mcpOauthGrant.findFirst({
                where: and(
                  eq(dbSchema.mcpOauthGrant.clientId, clientId),
                  eq(dbSchema.mcpOauthGrant.userId, user.id),
                ),
              })
            )?.organizationId;
          },
        },
        customAccessTokenClaims: async ({ referenceId }) =>
          referenceId ? { organization_id: referenceId } : {},
      }),
      sveltekitCookies(getRequestEvent),
    ].filter((x): x is NonNullable<typeof x> => !!x),
  });
};

type Auth = ReturnType<typeof createAuth>;
export { createAuth, getInvitationIdFromPath, type Auth };
