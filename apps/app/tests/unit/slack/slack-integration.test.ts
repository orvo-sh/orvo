import {
  buildSlackMessage,
  verifySlackSignature,
} from "$lib/server/services/slack-integration/shared";
import { createSendToDestination } from "$lib/server/services/notification-delivery/shared";
import { Encryption } from "@repo/encryption";
import { createHmac } from "node:crypto";
import { afterEach, describe, expect, test, vi } from "vitest";

describe("Slack integration helpers", () => {
  afterEach(() => vi.unstubAllGlobals());

  test("verifies a current Slack request signature", () => {
    const timestamp = "1777804800";
    const rawBody = "payload=%7B%22type%22%3A%22block_actions%22%7D";
    const signature = `v0=${createHmac("sha256", "signing-secret")
      .update(`v0:${timestamp}:${rawBody}`)
      .digest("hex")}`;

    expect(
      verifySlackSignature({
        rawBody,
        timestamp,
        signature,
        signingSecret: "signing-secret",
        now: new Date("2026-05-03T10:40:00.000Z"),
      }),
    ).toBe(true);
  });

  test("rejects expired and invalid Slack request signatures", () => {
    expect(
      verifySlackSignature({
        rawBody: "payload={}",
        timestamp: "1777820000",
        signature: "v0=invalid",
        signingSecret: "signing-secret",
        now: new Date("2026-05-03T10:40:00.000Z"),
      }),
    ).toBe(false);
  });

  test("builds incident actions without exposing telemetry payloads", () => {
    const message = buildSlackMessage(
      {
        app: { id: "app_1", name: "Production" },
        rule: {
          name: "High error rate",
          metricName: "$request.error_rate",
          comparator: "gt",
          threshold: 5,
          windowMinutes: 5,
        },
        incident: {
          id: "inc_1",
          url: "https://app.orvo.sh/a/app_1/incidents/inc_1",
        },
        evaluation: { observedValue: 8.7 },
        rawLogs: ["must not appear"],
      },
      "alert.opened",
      "ntds_1",
    );

    expect(message.text).toBe("Incident: High error rate");
    expect(JSON.stringify(message)).toContain("incident_resolve");
    expect(JSON.stringify(message)).toContain("scout_investigate");
    expect(JSON.stringify(message)).toContain("View in Orvo");
    expect(JSON.stringify(message)).not.toContain("must not appear");
  });

  test("includes recent deployment context in alert notifications when present", () => {
    const message = buildSlackMessage(
      {
        app: { id: "app_1", name: "Production" },
        rule: {
          name: "High error rate",
          metricName: "$request.error_rate",
          comparator: "gt",
          threshold: 5,
          windowMinutes: 5,
        },
        incident: {
          id: "inc_1",
          url: "https://app.orvo.sh/a/app_1/incidents/inc_1",
        },
        evaluation: { observedValue: 8.7 },
        recentDeployment: {
          id: "dep_1",
          service: "checkout-api",
          environment: "production",
          version: "v2.14.3",
          author: "Alex Rivera",
          url: "https://app.orvo.sh/a/app_1/deployments/dep_1",
        },
      },
      "alert.opened",
      "ntds_1",
    );

    const serialized = JSON.stringify(message);
    expect(serialized).toContain("Recent deployment:");
    expect(serialized).toContain(
      "checkout-api v2.14.3 (production) by Alex Rivera",
    );
    expect(serialized).toContain(
      "https://app.orvo.sh/a/app_1/deployments/dep_1",
    );
  });

  test("reports Slack bot message failures to the delivery retry pipeline", async () => {
    const encryption = new Encryption({ secret: "test-secret" });
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ ok: false, error: "channel_not_found" }),
        ),
    );

    const result = await createSendToDestination({
      encryption,
      email: null,
    })(
      {
        id: "ntds_1",
        kind: "slack",
        slackChannelId: "C123",
        slackBotTokenEncrypted: encryption.encrypt("xoxb-test-token"),
      } as never,
      { app: { name: "Production" } },
      "destination.test",
      "ntdl_1",
    );

    expect(result).toMatchObject({
      success: false,
      httpStatus: null,
      errorMessage: "Slack chat.postMessage failed: channel_not_found",
    });
    expect(fetch).toHaveBeenCalledWith(
      "https://slack.com/api/chat.postMessage",
      expect.objectContaining({
        body: expect.stringContaining('"channel":"C123"'),
      }),
    );
  });
});
