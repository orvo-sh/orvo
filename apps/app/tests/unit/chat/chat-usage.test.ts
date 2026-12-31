import { describe, expect, test } from "vitest";
import {
  calculateChatCredits,
  sumChatUsage,
} from "$lib/server/services/chat-usage";

describe("Scout credits", () => {
  test.each([
    [2_000, 300, 1],
    [5_000, 500, 2],
    [10_000, 1_000, 4],
    [50_000, 5_000, 20],
    [4_166, 0, 1],
    [4_167, 0, 2],
    [0, 694, 1],
    [0, 695, 2],
  ])(
    "charges %i input and %i output tokens as %i credits",
    (inputTokens, outputTokens, credits) => {
      expect(calculateChatCredits({ inputTokens, outputTokens })).toBe(credits);
    },
  );

  test("includes billed reasoning once and uses details if the output total is unavailable", () => {
    const outputTokenDetails = { textTokens: 100, reasoningTokens: 600 };
    expect(
      calculateChatCredits({ outputTokens: 700, outputTokenDetails }),
    ).toBe(2);
    expect(calculateChatCredits({ outputTokenDetails })).toBe(2);
    expect(calculateChatCredits({ inputTokens: 500, totalTokens: 1_200 })).toBe(
      2,
    );
  });

  test("preserves usage from calls that only report total tokens", () => {
    expect(
      sumChatUsage([
        { inputTokens: 1_000, outputTokens: 500 },
        { totalTokens: 8_000 },
      ]),
    ).toMatchObject({ credits: 3, totalTokens: 9_500 });
  });

  test("charges a minimum for a completed call but nothing without a call", () => {
    expect(calculateChatCredits({ totalTokens: 0 })).toBe(1);
    expect(sumChatUsage([]).credits).toBe(0);
  });
});
