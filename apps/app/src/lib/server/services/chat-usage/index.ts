import { Instrument } from "$lib/instrumentation";
import type { DB, Tx } from "@repo/db";
import type { Logger } from "@repo/logger";
import { createEnsureSelfHostedUsage } from "./methods/ensure-self-hosted-usage";
import { createCanStart } from "./methods/can-start";
import { createStartRun } from "./methods/start-run";
import { createFinishRun } from "./methods/finish-run";

import { createGetUsage } from "./methods/get-usage";
import { createRecordUsage } from "./methods/record-usage";

@Instrument({ prefix: "chatUsage" })
class ChatUsageService {
  private canStartMethod: ReturnType<typeof createCanStart>;
  private startRunMethod: ReturnType<typeof createStartRun>;
  private finishRunMethod: ReturnType<typeof createFinishRun>;
  private getUsageMethod: ReturnType<typeof createGetUsage>;
  private recordUsageMethod: ReturnType<typeof createRecordUsage>;

  constructor({
    db,
    logger,
    selfHosted,
  }: {
    db: DB;
    logger: Logger;
    selfHosted?: { credits: number; retentionDays: number };
  }) {
    const ensureUsage = selfHosted
      ? createEnsureSelfHostedUsage({ db, ...selfHosted })
      : undefined;
    const childLogger = logger.child("ChatUsageService");
    this.getUsageMethod = createGetUsage({
      db,
      logger: childLogger,
      ensureUsage,
      subscriptionRequired: !selfHosted,
    });
    this.canStartMethod = createCanStart({ getUsage: this.getUsageMethod });
    this.startRunMethod = createStartRun({
      db,
      getUsage: this.getUsageMethod,
      ensureUsage,
    });
    this.finishRunMethod = createFinishRun({ db });
    this.recordUsageMethod = createRecordUsage({ db, logger: childLogger });
  }

  async getUsage(context: { organizationId: string }, tx?: Tx) {
    return this.getUsageMethod(context, tx);
  }

  async canStart(context: { organizationId: string }) {
    return this.canStartMethod(context);
  }

  async startRun(context: { organizationId: string }) {
    return this.startRunMethod(context);
  }

  async finishRun(input: { id: string }, context: { organizationId: string }) {
    return this.finishRunMethod(input, context);
  }

  async recordUsage(
    calls: Parameters<ReturnType<typeof createRecordUsage>>[0],
    context: Parameters<ReturnType<typeof createRecordUsage>>[1],
  ) {
    return this.recordUsageMethod(calls, context);
  }
}

export { ChatUsageService };
export {
  calculateChatCredits,
  sumChatUsage,
  type ChatTokenUsage,
} from "./methods/shared";
