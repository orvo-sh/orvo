import type { MemoryCache } from "@repo/cache";
import { Instrument } from "$lib/instrumentation";
import type { Auth } from "$lib/server/auth";
import type { Email } from "$lib/server/email";
import type { Subscription } from "@better-auth/stripe";
import type { DB } from "@repo/db";
import type { Logger } from "@repo/logger";
import { z } from "zod";
import Stripe from "stripe";

import { createCreateBillingPortalSession } from "./methods/create-billing-portal-session";
import { createOpenBillingFlow } from "./methods/open-billing-flow";
import { createSyncOverageItems } from "./methods/sync-overage-items";
import { createReportMeterUsage } from "./methods/report-meter-usage";
import { createCompleteBillingFlow } from "./methods/complete-billing-flow";
import { createGetBillingState } from "./methods/get-billing-state";
import { createGetOrganizationAccessState } from "./methods/get-organization-access-state";
import { createOnSubscriptionCreated } from "./methods/on-subscription-created";
import { createReconcileSubscriptions } from "./methods/reconcile-subscriptions";
import { createSendBillingNotices } from "./methods/send-billing-notices";
import { createSendUsageThresholdNotice } from "./methods/send-usage-threshold-notice";
import { createStartFreeTrial } from "./methods/start-free-trial";
import { createSyncMeterUsage } from "./methods/sync-meter-usage";
import { createOnSubscriptionDeleted } from "./methods/subscription-lifecycle";
import { createUpdateBillingEmail } from "./methods/update-billing-email";
import { createUpdateOverageSettings } from "./methods/update-overage-settings";
import {
  createBillingPortalInputSchema,
  completeBillingFlowInputSchema,
  sendUsageThresholdNoticeInputSchema,
  startFreeTrialInputSchema,
  updateBillingEmailInputSchema,
  updateOverageSettingsInputSchema,
} from "./schema";
import {
  createGetCurrentSubscription,
  createIsOrganizationOwner,
  createSyncStripeSubscriptionState,
} from "./shared";

@Instrument({ prefix: "billing" })
class BillingService {
  private logger: Logger;
  private sendBillingNoticesMethod: ReturnType<typeof createSendBillingNotices>;
  private sendUsageThresholdNoticeMethod: ReturnType<
    typeof createSendUsageThresholdNotice
  >;
  private paymentMethodCache?: MemoryCache<boolean>;
  private completeBillingFlowMethod: ReturnType<
    typeof createCompleteBillingFlow
  >;
  private reconcileSubscriptionsMethod: ReturnType<
    typeof createReconcileSubscriptions
  >;
  private getBillingStateMethod: ReturnType<typeof createGetBillingState>;
  private getOrganizationAccessStateMethod: ReturnType<
    typeof createGetOrganizationAccessState
  >;
  private createBillingPortalSessionMethod: ReturnType<
    typeof createCreateBillingPortalSession
  >;
  private updateBillingEmailMethod: ReturnType<typeof createUpdateBillingEmail>;
  private updateOverageSettingsMethod: ReturnType<
    typeof createUpdateOverageSettings
  >;
  private startFreeTrialMethod: ReturnType<typeof createStartFreeTrial>;
  private onSubscriptionCreatedMethod: ReturnType<
    typeof createOnSubscriptionCreated
  >;
  private syncStripeSubscriptionStateMethod: ReturnType<
    typeof createSyncStripeSubscriptionState
  >;
  private syncMeterUsageMethod: ReturnType<typeof createSyncMeterUsage>;
  private onSubscriptionDeletedMethod: ReturnType<
    typeof createOnSubscriptionDeleted
  >;

  constructor(
    db: DB,
    logger: Logger,
    email: Email,
    stripe: Stripe,
    config: {
      paymentMethodCache?: MemoryCache<boolean>;
      proPriceId: string;
      ingestOveragePriceId: string;
      scoutOveragePriceId: string;
      trialDays: number;
      appBaseUrl: string;
      ingestEventName: string;
      scoutEventName: string;
    },
  ) {
    this.logger = logger.child("BillingService");
    this.paymentMethodCache = config.paymentMethodCache;
    this.sendBillingNoticesMethod = createSendBillingNotices({
      db,
      email,
      logger: this.logger,
      appBaseUrl: config.appBaseUrl,
    });
    this.sendUsageThresholdNoticeMethod = createSendUsageThresholdNotice({
      db,
      email,
      logger: this.logger,
      appBaseUrl: config.appBaseUrl,
    });
    const isOrganizationOwner = createIsOrganizationOwner({
      db,
    });
    const getCurrentSubscription = createGetCurrentSubscription({
      db,
    });
    const syncOverageItems = createSyncOverageItems({ stripe, config });
    const reportMeterUsage = createReportMeterUsage({ stripe, config });
    const syncStripeSubscriptionState = createSyncStripeSubscriptionState({
      db,
      stripe,
      logger: this.logger,
      config,
    });
    this.syncStripeSubscriptionStateMethod = syncStripeSubscriptionState;
    this.reconcileSubscriptionsMethod = createReconcileSubscriptions({
      onReconciled: this.sendBillingNoticesMethod,
      db,
      stripe,
      logger: this.logger,
      config,
      getCurrentSubscription,
      syncStripeSubscriptionState,
    });

    this.getBillingStateMethod = createGetBillingState({
      paymentMethodCache: config.paymentMethodCache,
      db,
      logger: this.logger,
      stripe,
      getCurrentSubscription,
      isOrganizationOwner,
    });
    this.getOrganizationAccessStateMethod = createGetOrganizationAccessState({
      db,
      logger: this.logger,
      getCurrentSubscription,
      reconcileSubscriptions: this.reconcileSubscriptionsMethod,
    });
    this.createBillingPortalSessionMethod = createCreateBillingPortalSession({
      db,
      logger: this.logger,
      openBillingFlow: createOpenBillingFlow({ db, stripe, config }),
      isOrganizationOwner,
    });
    this.completeBillingFlowMethod = createCompleteBillingFlow({
      db,
      stripe,
      logger: this.logger,
      isOrganizationOwner,
      getCurrentSubscription,
      reconcileSubscriptions: this.reconcileSubscriptionsMethod,
    });
    this.updateBillingEmailMethod = createUpdateBillingEmail({
      logger: this.logger,
      isOrganizationOwner,
    });
    this.updateOverageSettingsMethod = createUpdateOverageSettings({
      db,
      logger: this.logger,
      isOrganizationOwner,
      stripe,
      config,
      syncOverageItems,
      reportMeterUsage,
      reconcileSubscriptions: this.reconcileSubscriptionsMethod,
    });
    this.startFreeTrialMethod = createStartFreeTrial({
      db,
      logger: this.logger,
      stripe,
      config,
      isOrganizationOwner,
      syncStripeSubscriptionState,
    });
    this.onSubscriptionCreatedMethod = createOnSubscriptionCreated({
      logger: this.logger,
      stripe,
      syncStripeSubscriptionState,
    });
    this.syncMeterUsageMethod = createSyncMeterUsage({
      db,
      logger: this.logger,
      stripe,
      syncOverageItems,
      reportMeterUsage,
      reconcileSubscriptions: this.reconcileSubscriptionsMethod,
    });
    this.onSubscriptionDeletedMethod = createOnSubscriptionDeleted({
      reconcileSubscriptions: this.reconcileSubscriptionsMethod,
    });
  }

  async getBillingState(context: { organizationId: string; userId?: string }) {
    return this.getBillingStateMethod(context);
  }

  async completeBillingFlow(
    input: z.input<typeof completeBillingFlowInputSchema>,
    context: { organizationId: string; userId: string; origin: string },
  ) {
    try {
      return await this.completeBillingFlowMethod(input, context);
    } finally {
      // Portal returns must immediately reflect payment method changes.
      this.paymentMethodCache?.deletePrefix(`${context.organizationId}:`);
    }
  }

  async getOrganizationAccessState(context: { organizationId: string }) {
    return this.getOrganizationAccessStateMethod(context);
  }

  async createBillingPortalSession(
    input: z.input<typeof createBillingPortalInputSchema>,
    context: {
      organizationId: string;
      userId: string;
      headers: Headers;
      origin: string;
      authService: Auth;
    },
  ) {
    return this.createBillingPortalSessionMethod(input, context);
  }

  async updateBillingEmail(
    input: z.input<typeof updateBillingEmailInputSchema>,
    context: { organizationId: string; userId: string },
  ) {
    return this.updateBillingEmailMethod(input, context);
  }

  async updateOverageSettings(
    input: z.input<typeof updateOverageSettingsInputSchema>,
    context: { organizationId: string; userId: string },
  ) {
    return this.updateOverageSettingsMethod(input, context);
  }

  async startFreeTrial(
    input: z.input<typeof startFreeTrialInputSchema>,
    context: {
      organizationId: string;
      userId: string;
    },
  ) {
    try {
      return await this.startFreeTrialMethod(input, context);
    } finally {
      this.paymentMethodCache?.deletePrefix(`${context.organizationId}:`);
    }
  }

  async onSubscriptionCreated(subscription: Subscription) {
    return this.onSubscriptionCreatedMethod(subscription);
  }

  async syncStripeSubscriptionState(context: {
    organizationId: string;
    plan: "pro";
    stripeSubscription: Stripe.Subscription;
  }) {
    try {
      return await this.syncStripeSubscriptionStateMethod(context);
    } finally {
      this.paymentMethodCache?.deletePrefix(`${context.organizationId}:`);
    }
  }

  async syncMeterUsage() {
    return this.syncMeterUsageMethod();
  }

  async sendUsageThresholdNotice(
    input: z.input<typeof sendUsageThresholdNoticeInputSchema>,
  ) {
    return this.sendUsageThresholdNoticeMethod(input);
  }

  async reconcileSubscriptions(context?: { organizationId: string }) {
    return this.reconcileSubscriptionsMethod(context);
  }

  async onSubscriptionDeleted(_context: { organizationId: string }) {
    return this.onSubscriptionDeletedMethod(_context);
  }
}

export * from "./schema";
export { BillingService };
