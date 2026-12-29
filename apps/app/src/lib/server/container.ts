import { MemoryCache, createConcurrencyLimiter } from "@repo/cache";
import type { createGetPanelData } from "./services/dashboard/methods/get-panel-data";
import { dev } from "$app/environment";
import { env } from "$env/dynamic/private";
import { MAX_UPLOAD_FILE_SIZE_BYTES } from "$lib/constants";
import { createAuth } from "$lib/server/auth";
import { AgentService } from "$lib/server/services/agent";
import { AlertRuleService } from "$lib/server/services/alert-rule";
import { AlertWebhookDestinationService } from "$lib/server/services/alert-webhook-destination";
import { AppService } from "$lib/server/services/app";
import { AppSearchService } from "$lib/server/services/app-search";
import { DashboardService } from "$lib/server/services/dashboard";
import { DeploymentService } from "$lib/server/services/deployments";
import { BillingService } from "$lib/server/services/billing";
import {
  ChatService,
  createScoutContextPolicy,
} from "$lib/server/services/chat";
import { ChatUsageService } from "$lib/server/services/chat-usage";
import { HeartbeatService } from "$lib/server/services/heartbeat";
import { IncidentService } from "$lib/server/services/incident";
import { InvitationService } from "$lib/server/services/invitation";
import { IngestionKeyService } from "$lib/server/services/ingestion-key";
import { LogsService } from "$lib/server/services/logs";
import { MetricsService } from "$lib/server/services/metrics";
import { McpOauthGrantService } from "$lib/server/services/mcp-oauth-grant";
import { McpService } from "$lib/server/services/mcp";
import { NotificationDeliveryService } from "$lib/server/services/notification-delivery";
import { NotificationDestinationService } from "$lib/server/services/notification-destination";
import { OnboardingService } from "$lib/server/services/onboarding";
import { SlackIntegrationService } from "$lib/server/services/slack-integration";
import { ScoutNavigationService } from "$lib/server/services/scout-navigation";
import { TracesService } from "$lib/server/services/traces";
import { UploadService } from "$lib/server/services/upload";
import { getClickHouseClient } from "@repo/clickhouse";
import { getDb } from "@repo/db";
import { Encryption } from "@repo/encryption";
import { Logger } from "@repo/logger";
import { Storage } from "@repo/storage";
import { createOpenAI } from "@ai-sdk/openai";
import Stripe from "stripe";

import { Email } from "./email";
import { getDeployment } from "./deployment";
import { OrganizationService } from "./services/organization";

const createScoutModel = () =>
  env.OPENAI_API_KEY
    ? createOpenAI({ apiKey: env.OPENAI_API_KEY }).responses(
        env.OPENAI_MODEL || "gpt-6-luna",
      )
    : null;

// Scout's per-request token budget. The default is a conservative baseline, not the limit
// of any particular model; set the variables to match the deployed OPENAI_MODEL. Invalid
// values fail startup rather than silently over-filling a smaller context.
const createScoutPolicy = () =>
  createScoutContextPolicy({
    contextTokens: Number(env.OPENAI_CONTEXT_TOKENS || 128_000),
    outputReserveTokens: Number(env.OPENAI_OUTPUT_RESERVE_TOKENS || 32_000),
  });

const createInfrastructure = () => {
  const deployment = getDeployment(
    env.ORVO_DEPLOYMENT,
    env.SELF_HOSTED_RETENTION_DAYS,
    env.SELF_HOSTED_SCOUT_CREDITS,
  );
  if (deployment.selfHosted && !env.EMAIL_FROM)
    throw new Error("EMAIL_FROM is required for self-hosting.");
  const db = getDb(env.POSTGRES_URL);
  const clickhouse = getClickHouseClient({ url: env.CLICKHOUSE_URL });
  const storage =
    env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY && env.S3_ENDPOINT
      ? new Storage({
          accessKeyId: env.S3_ACCESS_KEY_ID,
          secretAccessKey: env.S3_SECRET_ACCESS_KEY,
          endpoint: env.S3_ENDPOINT,
          region: env.S3_REGION,
          bucket: env.S3_BUCKET_NAME,
        })
      : null;
  const stripe =
    !deployment.selfHosted && env.STRIPE_SECRET_KEY
      ? new Stripe(env.STRIPE_SECRET_KEY, { apiVersion: "2026-05-27.dahlia" })
      : null;
  const email = new Email({
    resendApiKey: env.RESEND_API_KEY,
    from: env.EMAIL_FROM,
    transport: dev ? "console" : "resend",
  });

  return {
    deployment,
    panelCache: new MemoryCache<
      Awaited<ReturnType<ReturnType<typeof createGetPanelData>>>
    >({
      ttlMs: 10_000,
      maxEntries: 500,
      maxSize: 32 * 1024 * 1024,
      sizeOf: (value) => Buffer.byteLength(JSON.stringify(value)),
    }),
    paymentMethodCache: new MemoryCache<boolean>({
      ttlMs: 60_000,
      maxEntries: 1000,
    }),
    runPanelQuery: createConcurrencyLimiter({ concurrency: 8, maxQueued: 200 }),
    db,
    clickhouse,
    storage,
    stripe,
    email,
    encryption: new Encryption({ secret: env.ENCRYPTION_SECRET }),
  };
};

let infrastructure: ReturnType<typeof createInfrastructure> | undefined;
const getInfrastructure = () => (infrastructure ??= createInfrastructure());

const createBillingService = (
  logger: Logger,
  {
    db,
    email,
    stripe,
    paymentMethodCache,
  }: ReturnType<typeof createInfrastructure>,
) =>
  stripe
    ? new BillingService(db, logger, email!, stripe, {
        paymentMethodCache,
        proPriceId: env.STRIPE_PRO_PRICE_ID,
        ingestOveragePriceId: env.STRIPE_INGEST_OVERAGE_PRICE_ID,
        scoutOveragePriceId: env.STRIPE_SCOUT_OVERAGE_PRICE_ID,
        trialDays: 14,
        appBaseUrl: env.ORIGIN,
        ingestEventName: "orvo_ingest_bytes_cumulative",
        scoutEventName: "orvo_scout_credits_cumulative",
      })
    : null;

const createServerContainer = (logger: Logger) => {
  const { db, clickhouse, storage, stripe, email, encryption } =
    getInfrastructure();
  const ingestionKeyService = new IngestionKeyService(db, logger);
  const agentService = new AgentService(
    db,
    clickhouse,
    logger,
    ingestionKeyService,
    {
      ingestBaseUrl: env.INGEST_BASE_URL,
    },
  );
  const notificationDeliveryService = new NotificationDeliveryService({
    db,
    logger,
    encryption,
    email,
  });
  const notificationDestinationService = new NotificationDestinationService(
    db,
    logger,
    encryption,
    notificationDeliveryService,
  );
  const alertRuleService = new AlertRuleService(db, logger, clickhouse);
  const alertWebhookDestinationService = new AlertWebhookDestinationService(
    db,
    logger,
    encryption,
    notificationDeliveryService,
  );
  const dashboardService = new DashboardService(db, clickhouse, logger, {
    panelCache: getInfrastructure().panelCache,
    runPanelQuery: getInfrastructure().runPanelQuery,
  });
  const logsService = new LogsService(clickhouse, logger);
  const tracesService = new TracesService(clickhouse, logger);
  const deploymentsService = new DeploymentService(db, clickhouse, logger);
  const incidentService = new IncidentService(db, logger);
  const metricsService = new MetricsService(clickhouse, logger);
  const heartbeatService = new HeartbeatService(
    db,
    clickhouse,
    logger,
    incidentService,
    {
      appBaseUrl: env.ORIGIN,
      ingestBaseUrl: env.INGEST_BASE_URL,
      subscriptionRequired: !getInfrastructure().deployment.selfHosted,
    },
  );
  const appService = new AppService({
    db,
    logger,
    ingestionKeyService,
    alertRuleService,
    clickhouse,
  });
  const invitationService = new InvitationService(db);
  const onboardingService = new OnboardingService(
    db,
    ingestionKeyService,
    { otlpBaseUrl: env.INGEST_INTERNAL_URL || env.INGEST_BASE_URL },
    logger,
  );
  const chatUsageService = new ChatUsageService({
    db,
    logger,
    selfHosted: getInfrastructure().deployment.selfHosted
      ? {
          credits: getInfrastructure().deployment.scoutCredits,
          retentionDays: getInfrastructure().deployment.retentionDays,
        }
      : undefined,
  });
  const billingService = createBillingService(logger, getInfrastructure());
  const uploadService = new UploadService(logger, storage, {
    cdnBaseUrl: env.CDN_BASE_URL,
    maxUploadSizeBytes: MAX_UPLOAD_FILE_SIZE_BYTES,
  });

  const organizationService = new OrganizationService({
    db,
    stripe,
    logger,
    appService,
  });

  const authService = createAuth(db, logger, email, billingService, {
    deleteSoleOrganization: (input, context) =>
      organizationService.deleteOrganization(input, context),
    secret: env.BETTER_AUTH_SECRET || env.ENCRYPTION_SECRET,
    baseUrl: env.ORIGIN,
    github:
      env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET
        ? {
            clientId: env.GITHUB_CLIENT_ID,
            clientSecret: env.GITHUB_CLIENT_SECRET,
          }
        : undefined,
    stripe: stripe
      ? {
          client: stripe,
          webhookSecret: env.STRIPE_WEBHOOK_SECRET,
          proPriceId: env.STRIPE_PRO_PRICE_ID,
          ingestOveragePriceId: env.STRIPE_INGEST_OVERAGE_PRICE_ID,
          scoutOveragePriceId: env.STRIPE_SCOUT_OVERAGE_PRICE_ID,
          trialDays: 14,
        }
      : undefined,
  });
  const mcpOauthGrantService = new McpOauthGrantService(db, logger);
  const mcpService = new McpService({
    alertRuleService,
    appService,
    heartbeatService,
    incidentService,
    logsService,
    metricsService,
    tracesService,
  });
  const scoutModel = createScoutModel();
  const appSearchService = new AppSearchService(db, logger, metricsService);
  const scoutNavigationService = new ScoutNavigationService({
    db,
    logger,
    model: scoutModel,
    usage: chatUsageService,
    dashboards: dashboardService,
    deployments: deploymentsService,
    traces: tracesService,
    search: appSearchService,
  });
  const chatService = new ChatService(
    db,
    logger,
    scoutModel,
    chatUsageService,
    {
      dashboardService,
      deploymentsService,
      alertRuleService,
      appService,
      logsService,
      tracesService,
      metricsService,
      incidentService,
      heartbeatService,
      notificationDestinationService,
    },
    env.ENCRYPTION_SECRET,
    env.CDN_BASE_URL,
    createScoutPolicy(),
  );
  const slackIntegrationService = new SlackIntegrationService({
    db,
    logger,
    encryption,
    notificationDeliveryService,
    incidentService,
    chatService,
    config: {
      clientId: env.SLACK_CLIENT_ID ?? "",
      clientSecret: env.SLACK_CLIENT_SECRET ?? "",
      redirectUri: new URL(
        "/api/integrations/slack/callback",
        env.ORIGIN,
      ).toString(),
      origin: env.ORIGIN,
    },
  });

  return {
    organizationService,
    authService,
    mcpOauthGrantService,
    mcpService,
    agentService,
    dashboardService,
    deploymentsService,
    uploadService,
    scoutNavigationService,
    appSearchService,
    billingService,
    chatService,
    appService,
    invitationService,
    alertRuleService,
    alertWebhookDestinationService,
    heartbeatService,
    ingestionKeyService,
    incidentService,
    logsService,
    metricsService,
    notificationDestinationService,
    onboardingService,
    slackIntegrationService,
    tracesService,
  };
};

const createWorkerContainer = (logger: Logger) => {
  const { db, clickhouse, email, encryption, stripe } = getInfrastructure();
  const billingService = createBillingService(logger, getInfrastructure());
  const notificationDeliveryService = new NotificationDeliveryService({
    db,
    logger,
    encryption,
    email,
  });
  const notificationDestinationService = new NotificationDestinationService(
    db,
    logger,
    encryption,
    notificationDeliveryService,
  );
  const incidentService = new IncidentService(db, logger);
  const ingestionKeyService = new IngestionKeyService(db, logger);
  const alertRuleService = new AlertRuleService(db, logger, clickhouse);
  const dashboardService = new DashboardService(db, clickhouse, logger, {
    panelCache: getInfrastructure().panelCache,
    runPanelQuery: getInfrastructure().runPanelQuery,
  });
  const logsService = new LogsService(clickhouse, logger);
  const tracesService = new TracesService(clickhouse, logger);
  const deploymentsService = new DeploymentService(db, clickhouse, logger);
  const metricsService = new MetricsService(clickhouse, logger);
  const heartbeatService = new HeartbeatService(
    db,
    clickhouse,
    logger,
    incidentService,
    {
      appBaseUrl: env.ORIGIN,
      ingestBaseUrl: env.INGEST_BASE_URL,
      subscriptionRequired: !getInfrastructure().deployment.selfHosted,
    },
  );
  const appService = new AppService({
    db,
    logger,
    ingestionKeyService,
    alertRuleService,
    clickhouse,
  });
  const chatUsageService = new ChatUsageService({
    db,
    logger,
    selfHosted: getInfrastructure().deployment.selfHosted
      ? {
          credits: getInfrastructure().deployment.scoutCredits,
          retentionDays: getInfrastructure().deployment.retentionDays,
        }
      : undefined,
  });
  const chatService = new ChatService(
    db,
    logger,
    createScoutModel(),
    chatUsageService,
    {
      dashboardService,
      deploymentsService,
      alertRuleService,
      appService,
      logsService,
      tracesService,
      metricsService,
      incidentService,
      heartbeatService,
      notificationDestinationService,
    },
    env.ENCRYPTION_SECRET,
    env.CDN_BASE_URL,
    createScoutPolicy(),
  );
  const slackIntegrationService = new SlackIntegrationService({
    db,
    logger,
    encryption,
    notificationDeliveryService,
    incidentService,
    chatService,
    config: {
      clientId: env.SLACK_CLIENT_ID ?? "",
      clientSecret: env.SLACK_CLIENT_SECRET ?? "",
      redirectUri: new URL(
        "/api/integrations/slack/callback",
        env.ORIGIN,
      ).toString(),
      origin: env.ORIGIN,
    },
  });

  const organizationService = new OrganizationService({
    db,
    logger,
    appService,
    stripe,
  });

  return {
    organizationService,
    billingService,
    clickhouse,
    db,
    deploymentsService,
    heartbeatService,
    incidentService,
    notificationDeliveryService,
    slackIntegrationService,
  };
};

export { createServerContainer, createWorkerContainer };
