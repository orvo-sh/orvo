import { MemoryCache, createConcurrencyLimiter } from "@repo/cache";
import type { createGetPanelData } from "./services/dashboard/methods/get-panel-data";
import { dev } from "$app/environment";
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
import { StatusPageService } from "$lib/server/services/status-page";
import { UptimeService } from "$lib/server/services/uptime";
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
import { getServerEnv } from "./env";
import { OrganizationService } from "./services/organization";

const createScoutModel = (openai: ReturnType<typeof getServerEnv>["openai"]) =>
  openai.apiKey
    ? createOpenAI({ apiKey: openai.apiKey }).responses(openai.model)
    : null;

// Scout's per-request token budget. The default is a conservative baseline, not the limit
// of any particular model; set the variables to match the deployed OPENAI_MODEL. Invalid
// values fail startup rather than silently over-filling a smaller context.
const createScoutPolicy = (openai: ReturnType<typeof getServerEnv>["openai"]) =>
  createScoutContextPolicy({
    contextTokens: openai.contextTokens,
    outputReserveTokens: openai.outputReserveTokens,
  });

const createInfrastructure = () => {
  const config = getServerEnv();
  const db = getDb(config.postgresUrl);
  const clickhouse = getClickHouseClient({ url: config.clickhouseUrl });
  const storage = config.storage ? new Storage(config.storage) : null;
  const statusPageStorage = config.statusPages.storage
    ? new Storage(config.statusPages.storage)
    : null;
  const stripe = config.stripe
    ? new Stripe(config.stripe.secretKey, { apiVersion: "2026-05-27.dahlia" })
    : null;
  const email = new Email({
    resendApiKey: config.resendApiKey,
    from: config.emailFrom,
    transport: dev ? "console" : "resend",
  });

  return {
    config,
    deployment: config.deployment,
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
    statusPageStorage,
    stripe,
    email,
    encryption: new Encryption({ secret: config.encryptionSecret }),
  };
};

let infrastructure: ReturnType<typeof createInfrastructure> | undefined;
const getInfrastructure = () => (infrastructure ??= createInfrastructure());

const createBillingService = (
  logger: Logger,
  {
    config,
    db,
    email,
    stripe,
    paymentMethodCache,
  }: ReturnType<typeof createInfrastructure>,
) =>
  stripe && config.stripe
    ? new BillingService(db, logger, email!, stripe, {
        paymentMethodCache,
        proPriceId: config.stripe.proPriceId,
        ingestOveragePriceId: config.stripe.ingestOveragePriceId,
        scoutOveragePriceId: config.stripe.scoutOveragePriceId,
        trialDays: 14,
        appBaseUrl: config.origin,
        ingestEventName: "orvo_ingest_bytes_cumulative",
        scoutEventName: "orvo_scout_credits_cumulative",
      })
    : null;

const createServerContainer = (logger: Logger) => {
  const { config, db, clickhouse, storage, stripe, email, encryption } =
    getInfrastructure();
  const ingestionKeyService = new IngestionKeyService(db, logger);
  const agentService = new AgentService(
    db,
    clickhouse,
    logger,
    ingestionKeyService,
    {
      ingestBaseUrl: config.ingestBaseUrl,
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
      appBaseUrl: config.origin,
      ingestBaseUrl: config.ingestBaseUrl,
      subscriptionRequired: !config.deployment.selfHosted,
    },
  );
  const uptimeService = new UptimeService(
    db,
    clickhouse,
    logger,
    incidentService,
    {
      appBaseUrl: config.origin,
      subscriptionRequired: !config.deployment.selfHosted,
    },
  );
  const statusPageService = new StatusPageService(
    db,
    clickhouse,
    logger,
    getInfrastructure().statusPageStorage,
    {
      domain: config.statusPages.domain,
      baseUrl: config.statusPages.baseUrl,
      cnameTarget: config.statusPages.cnameTarget,
      cloudflare: config.statusPages.cloudflare,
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
    { otlpBaseUrl: config.ingestInternalUrl || config.ingestBaseUrl },
    logger,
  );
  const chatUsageService = new ChatUsageService({
    db,
    logger,
    selfHosted: config.deployment.selfHosted
      ? {
          credits: config.deployment.scoutCredits,
          retentionDays: config.deployment.retentionDays,
        }
      : undefined,
  });
  const billingService = createBillingService(logger, getInfrastructure());
  const uploadService = new UploadService(logger, storage, {
    cdnBaseUrl: config.cdnBaseUrl,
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
    secret: config.authSecret,
    baseUrl: config.origin,
    github: config.github,
    stripe:
      stripe && config.stripe
        ? {
            client: stripe,
            webhookSecret: config.stripe.webhookSecret,
            proPriceId: config.stripe.proPriceId,
            ingestOveragePriceId: config.stripe.ingestOveragePriceId,
            scoutOveragePriceId: config.stripe.scoutOveragePriceId,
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
  const scoutModel = createScoutModel(config.openai);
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
    config.encryptionSecret,
    config.cdnBaseUrl,
    createScoutPolicy(config.openai),
  );
  const slackIntegrationService = new SlackIntegrationService({
    db,
    logger,
    encryption,
    notificationDeliveryService,
    incidentService,
    chatService,
    config: {
      clientId: config.slack.clientId,
      clientSecret: config.slack.clientSecret,
      redirectUri: new URL(
        "/api/integrations/slack/callback",
        config.origin,
      ).toString(),
      origin: config.origin,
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
    uptimeService,
    statusPageService,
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
  const { config, db, clickhouse, email, encryption, stripe } =
    getInfrastructure();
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
      appBaseUrl: config.origin,
      ingestBaseUrl: config.ingestBaseUrl,
      subscriptionRequired: !config.deployment.selfHosted,
    },
  );
  const uptimeService = new UptimeService(
    db,
    clickhouse,
    logger,
    incidentService,
    {
      appBaseUrl: config.origin,
      subscriptionRequired: !config.deployment.selfHosted,
    },
  );
  const statusPageService = new StatusPageService(
    db,
    clickhouse,
    logger,
    getInfrastructure().statusPageStorage,
    {
      domain: config.statusPages.domain,
      baseUrl: config.statusPages.baseUrl,
      cnameTarget: config.statusPages.cnameTarget,
      cloudflare: config.statusPages.cloudflare,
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
    selfHosted: config.deployment.selfHosted
      ? {
          credits: config.deployment.scoutCredits,
          retentionDays: config.deployment.retentionDays,
        }
      : undefined,
  });
  const chatService = new ChatService(
    db,
    logger,
    createScoutModel(config.openai),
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
    config.encryptionSecret,
    config.cdnBaseUrl,
    createScoutPolicy(config.openai),
  );
  const slackIntegrationService = new SlackIntegrationService({
    db,
    logger,
    encryption,
    notificationDeliveryService,
    incidentService,
    chatService,
    config: {
      clientId: config.slack.clientId,
      clientSecret: config.slack.clientSecret,
      redirectUri: new URL(
        "/api/integrations/slack/callback",
        config.origin,
      ).toString(),
      origin: config.origin,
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
    uptimeService,
    statusPageService,
    incidentService,
    notificationDeliveryService,
    slackIntegrationService,
  };
};

export { createServerContainer, createWorkerContainer };
