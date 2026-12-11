const PRO_PLAN = {
  priceUsd: 49,
  includedIngestGb: 150,
  ingestOveragePerGb: 0.32,
  includedScoutCredits: 1_200,
  scoutOveragePerThousandCredits: 1,
  retentionDays: 30,
  trialDays: 14
} as const;

const CUSTOM_QUOTE_AT = { ingestGb: 10_000, scoutCredits: 100_000 } as const;

const SCOUT_CREDIT_METER = {
  multiplier: 0.00024,
  outputWeight: 6
} as const;

export { CUSTOM_QUOTE_AT, PRO_PLAN, SCOUT_CREDIT_METER };
