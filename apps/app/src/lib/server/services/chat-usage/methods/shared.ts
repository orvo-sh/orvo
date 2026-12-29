import { PLANS } from "$lib/constants";

const CREDIT_MULTIPLIER = 0.00024;

type ChatTokenUsage = {
  inputTokens?: number | null;
  outputTokens?: number | null;
  totalTokens?: number | null;
  outputTokenDetails?: {
    textTokens?: number | null;
    reasoningTokens?: number | null;
  };
};

const tokenCount = (value: number | null | undefined) =>
  value != null && Number.isFinite(value)
    ? Math.max(0, Math.ceil(value))
    : undefined;

const sumChatUsage = (calls: readonly ChatTokenUsage[]) => {
  let inputTokens = 0;
  let outputTokens = 0;

  for (const call of calls) {
    const input = tokenCount(call.inputTokens);
    const total = tokenCount(call.totalTokens);
    const text = tokenCount(call.outputTokenDetails?.textTokens);
    const reasoning = tokenCount(call.outputTokenDetails?.reasoningTokens);
    // AI SDK outputTokens is the billed total, including reasoning. Use its
    // components only when the total is missing.
    const output =
      tokenCount(call.outputTokens) ??
      (text != null && reasoning != null
        ? text + reasoning
        : input != null && total != null
          ? Math.max(0, total - input)
          : (text ?? reasoning));

    inputTokens += input ?? Math.max(0, (total ?? 0) - (output ?? 0));
    outputTokens += output ?? 0;
  }

  return {
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    credits: calls.length
      ? Math.max(
          1,
          Math.ceil((inputTokens + outputTokens * 6) * CREDIT_MULTIPLIER),
        )
      : 0,
  };
};

const calculateChatCredits = (usage: ChatTokenUsage) =>
  sumChatUsage([usage]).credits;

const getAvailableChatCredits = (usage: {
  remainingCredits: number;
  canUseOverage: boolean;
  overageBudgetCents: number | null;
  overageCostCents: number;
}) =>
  usage.remainingCredits +
  (usage.canUseOverage
    ? usage.overageBudgetCents === null
      ? Infinity
      : Math.max(
          0,
          ((usage.overageBudgetCents - usage.overageCostCents) * 10) /
            PLANS.pro.scoutOveragePricePerThousandCredits,
        )
    : 0);

export {
  calculateChatCredits,
  sumChatUsage,
  getAvailableChatCredits,
  type ChatTokenUsage,
};
