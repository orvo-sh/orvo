import { MemoryCache, createConcurrencyLimiter } from "@repo/cache";
import type { createGetPanelData } from "./services/dashboard/methods/get-panel-data";
import { dev } from "$app/environment";
import { MAX_UPLOAD_FILE_SIZE_BYTES } from "$lib/constants";
import { createAuth } from "$lib/server/auth";
import { AgentService } from "$lib/server/services/agent";
import { AlertRuleService } from "$lib/server/services/alert-rule";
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
import { getNavigationPages } from "$lib/navigation/catalog";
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
import { getCapabilities } from "./capabilities";
import { getServerEnv } from "./env";
import { OrganizationService } from "./services/organization";

const trialDays = 14;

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
  const email = config.email
    ? new Email({
        ...config.email,
        transport: config.email.smtpUrl ? "smtp" : dev ? "console" : "resend",
      })
    : null;

  return {
    config,
    capabilities: getCapabilities(config),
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
  stripe && config.stripe && email
    ? new BillingService(db, logger, email, stripe, {
        paymentMethodCache,
        proPriceId: config.stripe.proPriceId,
        ingestOveragePriceId: config.stripe.ingestOveragePriceId,
        scoutOveragePriceId: config.stripe.scoutOveragePriceId,
        trialDays,
        appBaseUrl: config.origin,
        ingestEventName: "orvo_ingest_bytes_cumulative",
        scoutEventName: "orvo_scout_credits_cumulative",
      })
    : null;

/** Everything both the request container and the workers are built from. */
const createServices = (logger: Logger) => {
  const {
    config,
    db,
    clickhouse,
    stripe,
    email,
    encryption,
    panelCache,
    runPanelQuery,
    statusPageStorage,
  } = getInfrastructure();
  const scoutModel = createScoutModel(config.openai);
  const ingestionKeyService = new IngestionKeyService(db, logger);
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
    { emailEnabled: config.email !== null },
  );
  const alertRuleService = new AlertRuleService(db, logger, clickhouse);
  const dashboardService = new DashboardService(db, clickhouse, logger, {
    panelCache,
    runPanelQuery,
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
    statusPageStorage,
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
  const billingService = createBillingService(logger, getInfrastructure());
  const organizationService = new OrganizationService({
    db,
    stripe,
    logger,
    appService,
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
    services: {
      ingestionKeyService,
      notificationDestinationService,
      alertRuleService,
      dashboardService,
      logsService,
      tracesService,
      deploymentsService,
      incidentService,
      metricsService,
      heartbeatService,
      uptimeService,
      statusPageService,
      appService,
      billingService,
      organizationService,
      chatService,
      slackIntegrationService,
    },
    // Building blocks that routes must not reach through the container.
    internal: { scoutModel, chatUsageService, notificationDeliveryService },
  };
};

const createServerContainer = (logger: Logger) => {
  const { capabilities, config, db, clickhouse, storage, stripe, email } =
    getInfrastructure();
  const {
    services,
    internal: { scoutModel, chatUsageService },
  } = createServices(logger);
  const agentService = new AgentService(
    db,
    clickhouse,
    logger,
    services.ingestionKeyService,
    {
      appBaseUrl: config.origin,
      ingestBaseUrl: config.ingestBaseUrl,
      selfHosted: config.deployment.selfHosted,
    },
  );
  const invitationService = new InvitationService(db, {
    inviteOnly: config.deployment.inviteOnly,
  });
  const onboardingService = new OnboardingService(db, logger);
  const uploadService = new UploadService(logger, storage, {
    cdnBaseUrl: config.cdnBaseUrl,
    maxUploadSizeBytes: MAX_UPLOAD_FILE_SIZE_BYTES,
  });
  const authService = createAuth(db, logger, email, services.billingService, {
    deleteSoleOrganization: (input, context) =>
      services.organizationService.deleteOrganization(input, context),
    canSignUp: (input) => invitationService.canSignUp(input),
    secret: config.authSecret,
    baseUrl: config.origin,
    rateLimit: config.authRateLimit,
    github: config.github,
    stripe:
      stripe && config.stripe
        ? {
            client: stripe,
            webhookSecret: config.stripe.webhookSecret,
            proPriceId: config.stripe.proPriceId,
            ingestOveragePriceId: config.stripe.ingestOveragePriceId,
            scoutOveragePriceId: config.stripe.scoutOveragePriceId,
            trialDays,
          }
        : undefined,
  });
  const mcpOauthGrantService = new McpOauthGrantService(db, logger);
  const mcpService = new McpService({ ...services, agentService });
  const appSearchService = new AppSearchService(
    db,
    logger,
    services.metricsService,
  );
  const deployment = {
    ingestBaseUrl: config.ingestBaseUrl,
    selfHosted: config.deployment.selfHosted,
  };
  const scoutNavigationService = new ScoutNavigationService({
    db,
    logger,
    model: scoutModel,
    usage: chatUsageService,
    dashboards: services.dashboardService,
    deployments: services.deploymentsService,
    traces: services.tracesService,
    search: appSearchService,
    pages: getNavigationPages({ capabilities, deployment }),
  });

  return {
    ...services,
    agentService,
    appSearchService,
    authService,
    capabilities,
    deployment,
    invitationService,
    mcpOauthGrantService,
    mcpService,
    onboardingService,
    scoutNavigationService,
    uploadService,
  };
};

const createWorkerContainer = (logger: Logger) => {
  const { db, clickhouse } = getInfrastructure();
  const {
    services,
    internal: { notificationDeliveryService },
  } = createServices(logger);

  return {
    billingService: services.billingService,
    clickhouse,
    db,
    heartbeatService: services.heartbeatService,
    incidentService: services.incidentService,
    notificationDeliveryService,
    organizationService: services.organizationService,
    slackIntegrationService: services.slackIntegrationService,
    statusPageService: services.statusPageService,
    uptimeService: services.uptimeService,
  };
};

export { createServerContainer, createWorkerContainer };
