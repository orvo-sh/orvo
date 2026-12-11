import { CUSTOM_QUOTE_AT, PRO_PLAN, SCOUT_CREDIT_METER } from '$lib/pricing';
import type { RequestHandler } from './$types';

const amount = (value: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2
  }).format(value);

const exampleIngestGb = 250;
const exampleScoutCredits = 3_200;

const exampleIngestOverage =
  Math.max(0, exampleIngestGb - PRO_PLAN.includedIngestGb) * PRO_PLAN.ingestOveragePerGb;
const exampleScoutOverage =
  (Math.max(0, exampleScoutCredits - PRO_PLAN.includedScoutCredits) / 1_000) *
  PRO_PLAN.scoutOveragePerThousandCredits;

const GET: RequestHandler = () =>
  new Response(
    `# Orvo pricing

All prices are in USD before applicable taxes.

| Plan | Price | Included |
| --- | ---: | --- |
| Pro | ${amount(PRO_PLAN.priceUsd)}/month | ${PRO_PLAN.includedIngestGb} GB of telemetry ingest and ${PRO_PLAN.includedScoutCredits.toLocaleString('en-US')} Scout credits per month; ${PRO_PLAN.retentionDays}-day telemetry retention |
| Enterprise | Custom | Custom ingest and retention, security review and procurement support, and priority support. Contact [team@orvo.sh](mailto:team@orvo.sh). |

Pro has a ${PRO_PLAN.trialDays}-day free trial with no credit card required. There are no per-host, per-seat, or per-query fees.

## Pro usage and overages

| Monthly usage meter | Included | Rate above the allowance, if enabled |
| --- | ---: | ---: |
| Telemetry ingest (logs, traces, and metrics combined) | ${PRO_PLAN.includedIngestGb} GB | ${amount(PRO_PLAN.ingestOveragePerGb)} per additional GB |
| Scout credits | ${PRO_PLAN.includedScoutCredits.toLocaleString('en-US')} credits | ${amount(PRO_PLAN.scoutOveragePerThousandCredits)} per 1,000 additional credits |

Ingest and Scout overages are enabled separately. If overages are disabled for a meter, usage stops at that meter's included allowance.

For quotes at ${CUSTOM_QUOTE_AT.ingestGb / 1_000} TB of ingest or ${CUSTOM_QUOTE_AT.scoutCredits.toLocaleString('en-US')} Scout credits per month or more, contact [team@orvo.sh](mailto:team@orvo.sh). These are quote thresholds, not usage caps.

### How Scout credits are counted

For each metered Scout turn, add up tokens across its model calls. Output tokens include billed reasoning. Credits are calculated as \`max(1, ceil((input tokens + ${SCOUT_CREDIT_METER.outputWeight} × output tokens) × ${SCOUT_CREDIT_METER.multiplier}))\`. This rounds up once per turn, with a minimum of one credit. The same calculation applies across models.

One credit covers up to ${Math.floor(1 / SCOUT_CREDIT_METER.multiplier).toLocaleString('en-US')} input-only tokens or ${Math.floor(1 / (SCOUT_CREDIT_METER.multiplier * SCOUT_CREDIT_METER.outputWeight)).toLocaleString('en-US')} output-only tokens. When both are present, their weighted usage is combined.

### Example monthly bill

With both overages enabled, ${exampleIngestGb} GB of ingest and ${exampleScoutCredits.toLocaleString('en-US')} Scout credits cost:

| Line item | Cost |
| --- | ---: |
| Pro plan | ${amount(PRO_PLAN.priceUsd)} |
| Ingest overage | ${amount(exampleIngestOverage)} |
| Scout overage | ${amount(exampleScoutOverage)} |
| Total before taxes | ${amount(PRO_PLAN.priceUsd + exampleIngestOverage + exampleScoutOverage)} |
`,
    { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } }
  );

export { GET };
