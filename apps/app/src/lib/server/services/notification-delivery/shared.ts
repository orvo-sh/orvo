import { createHash } from "node:crypto";
import type { Email, EmailInput } from "$lib/server/email";
import { recordError } from "$lib/instrumentation";
import {
  notificationDestination,
  notificationEventType,
} from "@repo/db/schema";
import type { Encryption } from "@repo/encryption";
import { formatDuration } from "@repo/utils";

import { buildSlackMessage } from "../slack-integration/shared";
import { postSlackMessage } from "../slack-integration/slack-client";
import { sendWebhook, WebhookDeliveryError } from "./webhook-http";

const deliveryRetryMinutes = [1, 5, 15];

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const buildEmailContent = (
  payload: Record<string, unknown>,
  eventType: (typeof notificationEventType.enumValues)[number],
) => {
  const heartbeat = payload.heartbeat as
    | {
        name?: string;
        expectedEverySeconds?: number;
        graceSeconds?: number;
        lastCheckInAt?: string | null;
      }
    | undefined;
  const app = payload.app as { name?: string } | undefined;

  if (eventType === "destination.test") {
    const destination = payload.destination as { name?: string } | undefined;
    if (!app?.name || (!destination?.name && !heartbeat?.name)) {
      return null;
    }

    return {
      subject: destination?.name
        ? `Notification destination test: ${destination.name}`
        : `Heartbeat test alert: ${heartbeat?.name}`,
      template: "destination-test" as const,
      props: {
        appName: app.name,
        destinationName:
          destination?.name ?? heartbeat?.name ?? "Heartbeat monitor",
      },
    };
  }

  if (eventType === "heartbeat.missed" || eventType === "heartbeat.recovered") {
    if (!heartbeat?.name || !app?.name) {
      return null;
    }

    if (eventType === "heartbeat.missed") {
      return {
        subject: `Heartbeat missed: ${heartbeat.name}`,
        template: "heartbeat-missed" as const,
        props: {
          appName: app.name,
          heartbeatName: heartbeat.name,
          expectedEvery: formatDuration(heartbeat.expectedEverySeconds ?? 0),
          grace: formatDuration(heartbeat.graceSeconds ?? 0),
          lastCheckInAt: heartbeat.lastCheckInAt ?? "Never",
        },
      };
    }

    return {
      subject: `Heartbeat recovered: ${heartbeat.name}`,
      template: "heartbeat-recovered" as const,
      props: {
        appName: app.name,
        heartbeatName: heartbeat.name,
        expectedEvery: formatDuration(heartbeat.expectedEverySeconds ?? 0),
        recoveredAt:
          typeof payload.timestamp === "string"
            ? payload.timestamp
            : new Date().toISOString(),
      },
    };
  }

  if (eventType === "uptime.down" || eventType === "uptime.recovered") {
    const monitor = payload.monitor as
      | {
          name?: string;
          url?: string;
          regions?: Array<{
            region?: string;
            colo?: string;
            ok?: boolean;
            statusCode?: number | null;
            durationMs?: number;
            error?: string | null;
          }>;
        }
      | undefined;
    if (!monitor?.name || !app?.name) {
      return null;
    }
    const regions =
      (monitor.regions ?? [])
        .map(
          (region) =>
            `${region.region ?? "?"} (${region.colo ?? "?"}): ${
              region.ok
                ? `${region.statusCode ?? "OK"} in ${region.durationMs ?? 0} ms`
                : (region.error ?? "failed")
            }`,
        )
        .join("; ") || "No region results";
    const props = {
      appName: app.name,
      monitorName: monitor.name,
      url: monitor.url ?? "",
      regions,
      at:
        typeof payload.timestamp === "string"
          ? payload.timestamp
          : new Date().toISOString(),
    };
    return eventType === "uptime.down"
      ? {
          subject: `Down: ${monitor.name}`,
          template: "uptime-down" as const,
          props,
        }
      : {
          subject: `Recovered: ${monitor.name}`,
          template: "uptime-recovered" as const,
          props,
        };
  }

  const rule = payload.rule as
    | {
        name?: string;
        metricName?: string;
        comparator?: string;
        threshold?: number;
        windowMinutes?: number;
      }
    | undefined;
  const incident = payload.incident as
    | {
        entity?: {
          type?: string;
          id?: string;
          name?: string | null;
        };
      }
    | undefined;
  const evaluation = payload.evaluation as
    | {
        observedValue?: number | null;
      }
    | undefined;

  if (app?.name && rule?.name) {
    const entityLabel =
      incident?.entity?.name ??
      incident?.entity?.id ??
      (incident?.entity?.type === "app" ? app.name : "Unknown entity");
    const observedValue =
      typeof evaluation?.observedValue === "number"
        ? formatObservedValue(evaluation.observedValue)
        : "No data";
    const threshold =
      typeof rule.threshold === "number"
        ? `${formatComparator(rule.comparator)} ${formatObservedValue(rule.threshold)}`
        : "Unknown threshold";
    const windowLabel =
      typeof rule.windowMinutes === "number"
        ? `${rule.windowMinutes}m`
        : "Unknown";

    if (eventType === "alert.opened") {
      const recentDeployment = payload.recentDeployment as
        | {
            service?: string;
            environment?: string;
            version?: string;
            author?: string | null;
            url?: string;
          }
        | undefined;
      const deploymentLabel = recentDeployment?.version
        ? [
            recentDeployment.service
              ? escapeHtml(recentDeployment.service)
              : "",
            escapeHtml(recentDeployment.version),
            recentDeployment.environment
              ? `(${escapeHtml(recentDeployment.environment)})`
              : "",
            recentDeployment.author
              ? `by ${escapeHtml(recentDeployment.author)}`
              : "",
          ]
            .filter(Boolean)
            .join(" ")
        : "";
      const recentDeploymentSection = deploymentLabel
        ? recentDeployment?.url && /^https?:\/\//i.test(recentDeployment.url)
          ? `<p>Recent deployment: <a href="${escapeHtml(recentDeployment.url)}">${deploymentLabel}</a></p>`
          : `<p>Recent deployment: ${deploymentLabel}</p>`
        : "";

      return {
        subject: `Alert opened: ${rule.name}`,
        template: "threshold-alert-opened" as const,
        props: {
          appName: app.name,
          entityName: entityLabel,
          observedValue,
          ruleName: rule.name,
          metricName: rule.metricName ?? "Unknown metric",
          threshold,
          window: windowLabel,
          recentDeploymentSection,
        },
      };
    }

    if (eventType === "alert.renotified") {
      return {
        subject: `Alert still firing: ${rule.name}`,
        template: "threshold-alert-renotified" as const,
        props: {
          appName: app.name,
          entityName: entityLabel,
          observedValue,
          ruleName: rule.name,
          metricName: rule.metricName ?? "Unknown metric",
          threshold,
          window: windowLabel,
        },
      };
    }

    if (eventType === "alert.resolved") {
      return {
        subject: `Alert resolved: ${rule.name}`,
        template: "threshold-alert-resolved" as const,
        props: {
          appName: app.name,
          entityName: entityLabel,
          observedValue,
          resolvedAt:
            typeof payload.timestamp === "string"
              ? payload.timestamp
              : new Date().toISOString(),
          ruleName: rule.name,
          metricName: rule.metricName ?? "Unknown metric",
        },
      };
    }
  }

  return null;
};

const sendEmailContent = async (
  email: Email,
  recipient: string,
  content: Omit<EmailInput, "to" | "from" | "idempotencyKey">,
  deliveryId: string,
) =>
  email.sendEmail({
    to: recipient,
    // A retry repeats the whole delivery; the provider drops repeats of this key.
    idempotencyKey: `notification-${deliveryId}-${createHash("sha256").update(recipient).digest("hex").slice(0, 16)}`,
    ...content,
  } as EmailInput);

const formatComparator = (comparator?: string) => {
  switch (comparator) {
    case "gt":
      return ">";
    case "gte":
      return ">=";
    case "lt":
      return "<";
    case "lte":
      return "<=";
    default:
      return "?";
  }
};

const formatObservedValue = (value: number) =>
  Number.isInteger(value) ? `${value}` : value.toFixed(2);

const createSendToDestination =
  ({ encryption, email }: { encryption: Encryption; email: Nullable<Email> }) =>
  async (
    destination: typeof notificationDestination.$inferSelect,
    payload: Record<string, unknown>,
    eventType: (typeof notificationEventType.enumValues)[number],
    deliveryId: string,
  ) => {
    if (destination.kind === "slack") {
      try {
        if (
          !destination.slackBotTokenEncrypted ||
          !destination.slackChannelId
        ) {
          return {
            success: false as const,
            httpStatus: null,
            errorMessage:
              "Choose a Slack notification channel before sending notifications.",
          };
        }

        await postSlackMessage(
          encryption.decrypt(destination.slackBotTokenEncrypted),
          {
            channel: destination.slackChannelId,
            ...buildSlackMessage(payload, eventType, destination.id),
          },
        );
        return {
          success: true as const,
          httpStatus: 200,
          errorMessage: null,
        };
      } catch (error) {
        recordError(error);
        return {
          success: false as const,
          httpStatus: null,
          errorMessage:
            error instanceof Error
              ? error.message
              : "Slack message request failed.",
        };
      }
    }

    if (destination.kind === "webhook") {
      try {
        const headers = destination.webhookHeadersEncrypted
          ? (JSON.parse(
              encryption.decrypt(destination.webhookHeadersEncrypted),
            ) as Array<{ key: string; value: string }>)
          : [];
        const status = await sendWebhook(
          destination.webhookUrl ?? "",
          headers,
          payload,
        );
        const success = status >= 200 && status < 300;
        return {
          success,
          httpStatus: status || null,
          errorMessage: success
            ? null
            : status >= 300 && status < 400
              ? "Webhook redirects are not supported. Use the final URL."
              : status
                ? `Webhook returned HTTP ${status}.`
                : "Webhook request failed.",
        };
      } catch (error) {
        const safeError =
          error instanceof WebhookDeliveryError
            ? error
            : new WebhookDeliveryError("Webhook request failed.");
        recordError(safeError);
        return {
          success: false as const,
          httpStatus: null,
          errorMessage: safeError.message,
        };
      }
    }

    if (!email) {
      return {
        success: false as const,
        httpStatus: null,
        errorMessage: "Email delivery is not configured.",
      };
    }

    const recipients = destination.emailRecipients.filter(Boolean);
    if (recipients.length === 0) {
      return {
        success: false as const,
        httpStatus: null,
        errorMessage: "Email destination has no recipients.",
      };
    }

    const emailContent = buildEmailContent(payload, eventType);
    if (!emailContent) {
      return {
        success: false as const,
        httpStatus: null,
        errorMessage: "Unsupported email notification type.",
      };
    }

    // One rejected address must not keep the others from being notified.
    let failure: unknown;
    for (const recipient of recipients) {
      try {
        await sendEmailContent(email, recipient, emailContent, deliveryId);
      } catch (error) {
        recordError(error);
        failure ??= error;
      }
    }

    if (failure) {
      return {
        success: false as const,
        httpStatus: null,
        errorMessage:
          failure instanceof Error ? failure.message : "Email request failed.",
      };
    }

    return {
      success: true as const,
      httpStatus: null,
      errorMessage: null,
    };
  };

export { createSendToDestination, deliveryRetryMinutes };
