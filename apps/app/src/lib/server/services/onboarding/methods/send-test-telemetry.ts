import { recordError } from "$lib/instrumentation";
import type { IngestionKeyService } from "$lib/server/services/ingestion-key";
import type { Logger } from "@repo/logger";
import { err, ok } from "@repo/utils";
import { z } from "zod";

import { sendTestTelemetryInputSchema } from "../schema";
import {
  buildTestLogPayload,
  buildTestMetricPayload,
  buildTestTracePayload,
} from "../shared";

const createSendTestTelemetry =
  ({
    ingestionKeyService,
    logger,
    config,
  }: {
    ingestionKeyService: IngestionKeyService;
    logger: Logger;
    config: { otlpBaseUrl: string };
  }) =>
  async (
    input: z.input<typeof sendTestTelemetryInputSchema>,
    context: { appId: string; userId: string },
  ) => {
    const validated = sendTestTelemetryInputSchema.safeParse(input);
    if (!validated.success) {
      return err(validated.error.message);
    }

    try {
      const existingKeyResult = await ingestionKeyService.getIngestionKey(
        {},
        {
          appId: context.appId,
        },
      );

      if (!existingKeyResult.success) {
        return err(existingKeyResult.error);
      }

      const keyResult = existingKeyResult.data.key
        ? ok({ key: existingKeyResult.data.key.key })
        : await ingestionKeyService.createIngestionKey(
            { name: "Default key" },
            { appId: context.appId, userId: context.userId },
          );

      if (!keyResult.success) {
        return err(keyResult.error);
      }

      const key = keyResult.data.key;
      const otlpBaseUrl = config.otlpBaseUrl;
      const signals = validated.data.signals;
      const results: Array<{ signal: string; status: number }> = [];

      if (signals.includes("traces")) {
        const response = await fetch(`${otlpBaseUrl}/v1/traces`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${key}`,
          },
          body: JSON.stringify(buildTestTracePayload()),
        });
        results.push({ signal: "traces", status: response.status });
      }

      if (signals.includes("logs")) {
        const response = await fetch(`${otlpBaseUrl}/v1/logs`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${key}`,
          },
          body: JSON.stringify(buildTestLogPayload()),
        });
        results.push({ signal: "logs", status: response.status });
      }

      if (signals.includes("metrics")) {
        const response = await fetch(`${otlpBaseUrl}/v1/metrics`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${key}`,
          },
          body: JSON.stringify(buildTestMetricPayload()),
        });
        results.push({ signal: "metrics", status: response.status });
      }

      const failures = results.filter((result) => result.status !== 202);
      if (failures.length > 0) {
        logger.warn("sendTestTelemetry: test signals rejected", {
          appId: context.appId,
          results,
        });
        return err("Failed to send some test signals.");
      }

      logger.info("sendTestTelemetry: test telemetry sent", {
        appId: context.appId,
        userId: context.userId,
        signals,
      });
      return ok({ sentAt: new Date().toISOString(), signals });
    } catch (error) {
      recordError(error);
      logger.error("Failed to send test telemetry", error as Error);
      return err("Failed to send test telemetry.");
    }
  };

export { createSendTestTelemetry };
