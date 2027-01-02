import { getHomeSuggestions } from '@app/routes/(dashboard)/a/[app_id]/home/home-suggestions';
import type { ChatContextDescriptor } from '@app/lib/chat/types';
import {
  alertsRules,
  demoDestinations,
  FEATURED_TRACE_ID,
  getHomePageData
} from '../fixtures/demo-data';

type ScoutStep = { tool: string; intent: string };
type ScoutAnswer = {
  /** Names the answer in analytics. */
  id: string;
  title: string;
  steps: ScoutStep[];
  text: string;
};
type Recorded = {
  matches: (prompt: string, context: ChatContextDescriptor | null) => boolean;
  answer: (context: ChatContextDescriptor | null) => ScoutAnswer;
};

// Every number below is also visible in the workspace; keep them in step with
// the fixtures. Scout reports correlation and never claims an unseen cause.
const release = '[payments-service v2.14.3](orvo://deployment/dep_v2_14_3)';
const failedCheckout = `[this failed checkout](orvo://trace/${FEATURED_TRACE_ID})`;

const regression: ScoutAnswer = {
  id: 'release_regression',
  title: 'Checkout errors after v2.14.3',
  steps: [
    { tool: 'get_incident', intent: 'Read the open checkout incident' },
    {
      tool: 'get_deployment_impact',
      intent: 'Compared payments-service before and after v2.14.3'
    },
    { tool: 'get_trace', intent: 'Followed a failed checkout' }
  ],
  text: `**Very likely.** Checkout errors climbed right after ${release} shipped, and the failures look alike: payments can't get a database connection.

| | Before | After |
| --- | --- | --- |
| Error rate | 0.42% | **2.38%** |
| p95 latency | 192 ms | **418 ms** |
| Requests | 442/min | 428/min |

Traffic held steady, so load doesn't explain it. In ${failedCheckout}, 1.80 of 1.84 seconds went on waiting for Postgres. All 20 connections were in use and none were idle.

**What I'd do:** roll back to v2.14.2 and watch the pool drain. The timing is strong evidence, not proof, so compare how the two versions hold connections before you ship again.`
};

const failing: ScoutAnswer = {
  id: 'payments_failing',
  title: 'Why payments-service is failing',
  steps: [
    { tool: 'search_traces', intent: 'Searched failed payments traces' },
    { tool: 'search_logs', intent: 'Read the matching error logs' },
    { tool: 'get_service_graph', intent: 'Checked what payments depends on' }
  ],
  text: `**It's running out of database connections.** The failed requests I checked end in \`PoolAcquireTimeout\`, with 20 connections active and 0 idle.

- **Where it waits:** ${failedCheckout} spent 1.80 seconds queued for a Postgres connection before giving up.
- **When it began:** the error rate was 0.42% until ${release} went out. It has been 2.38% since.
- **What it isn't:** Stripe. Those calls fail about 0.3% of the time.

Roll back to v2.14.2 first. If errors persist, look for code that holds a connection open during the payment call.`
};

const latency: ScoutAnswer = {
  id: 'latency',
  title: 'What slowed p95 latency',
  steps: [
    { tool: 'query_metrics', intent: 'Charted p95 latency by service' },
    { tool: 'list_deployments', intent: 'Checked deployments in this window' },
    { tool: 'get_trace', intent: 'Read a slow trace' }
  ],
  text: `**Requests are queueing for a database connection.** p95 on payments went from 192 ms to 418 ms when ${release} shipped.

The time isn't spent in queries. In ${failedCheckout}, \`postgres.pool.acquire\` takes 1.80 of 1.84 seconds, while the pool sits at 20 active and 0 idle.

Checkout waits on payments, so it slows down too. Inventory, cart and shipping are steady.`
};

const spike: ScoutAnswer = {
  id: 'error_spike',
  title: 'What caused the error spike',
  steps: [
    { tool: 'query_metrics', intent: 'Located the spike in the error rate' },
    { tool: 'list_deployments', intent: 'Checked what shipped around it' },
    { tool: 'search_traces', intent: 'Sampled failed requests' }
  ],
  text: `**It starts with ${release}.** The error rate had been sitting at 0.42%, then moved to 2.38% once that version was live.

The failed requests share one error, \`PoolAcquireTimeout\`. ${failedCheckout.replace('[this', '[This')} shows it clearly: 1.80 seconds waiting for a Postgres connection that never came free.

No other service deployed in that window.`
};

const slowService = (service: string): ScoutAnswer => ({
  id: 'slow_service',
  title: `What slows ${service}`,
  steps: [
    { tool: 'search_traces', intent: `Searched the slowest ${service} traces` },
    { tool: 'get_trace', intent: 'Read where the time goes' }
  ],
  text: `**Mostly waiting on payments.** ${service} calls payments-service during checkout, and payments has been slow since ${release} shipped.

In ${failedCheckout}, the payment step takes 1.80 of 1.84 seconds. Everything else in the request finishes quickly.

Fixing payments should bring ${service} back down without changing it.`
});

const lastDay: ScoutAnswer = {
  id: 'last_24_hours',
  title: 'The last 24 hours',
  steps: [
    { tool: 'list_deployments', intent: 'Listed deployments from the last day' },
    { tool: 'list_incidents', intent: 'Listed incidents from the last day' }
  ],
  text: `**One thing needs you now: checkout.** Errors rose after ${release}, and the incident is still open.

| When | What | State |
| --- | --- | --- |
| 18 min ago | ${release} | Errors up, incident open |
| 2 h ago | [payments-service v2.14.2](orvo://deployment/dep_v2_14_2) | Healthy |
| 5 h ago | [inventory-service v1.9.0](orvo://deployment/dep_v1_9_0) | Rollout failed |
| 19 h ago | Nightly billing sync missed | Recovered in 17 min |

Start with ${failedCheckout}, then come back to the inventory rollout.`
};

const heartbeat = (id: string, title: string, intent: string, text: string): ScoutAnswer => ({
  id,
  title,
  steps: [{ tool: 'get_heartbeat_monitor', intent }],
  text
});

const currentRule = (context: ChatContextDescriptor | null) =>
  alertsRules.find((rule) => rule.id === context?.resourceId) ?? alertsRules[0]!;

const reviewRule = (context: ChatContextDescriptor | null): ScoutAnswer => {
  const rule = currentRule(context);
  const destinations = demoDestinations
    .filter(({ id }) => rule.destinationIds.includes(id))
    .map(({ name }) => `**${name}**`)
    .join(' and ');
  return {
    id: 'alert_rule_review',
    title: `Review of ${rule.name}`,
    steps: [{ tool: 'get_alert_rule', intent: 'Read the alert rule' }],
    text: `**This rule is in good shape.**

- **Condition:** fires when \`${rule.metricName}\` stays above ${rule.threshold} ${rule.metricUnit} over ${rule.windowMinutes} minutes.
- **Filters:** payments-service in production, so staging can't page anyone.
- **Notifications:** ${destinations}, repeating every ${rule.renotifyMinutes} minutes.

${
  rule.openIncident
    ? `It's firing right now at ${rule.openIncident.lastObservedValue}${rule.metricUnit}, which matches the jump after ${release}.`
    : "It's quiet at the moment. p95 is 418 ms, inside the limit but more than double its usual 192 ms."
}`
  };
};

const threshold = (context: ChatContextDescriptor | null): ScoutAnswer => {
  const isErrorRate = currentRule(context).id === 'alrt_checkout_err';
  return {
    id: 'alert_threshold',
    title: 'Choosing a threshold',
    steps: [
      { tool: 'get_alert_rule', intent: 'Read the alert rule' },
      { tool: 'query_metrics', intent: 'Checked recent values' }
    ],
    text: isErrorRate
      ? `**Try 1%.** A normal error rate here is 0.42%, so 1% leaves room for noise and still catches a problem like today's, which sits at 2.38%.

At 2% you only hear about it once errors are about five times higher than usual.`
      : `**Try 350 ms.** p95 normally sits at 192 ms. It's at 418 ms now, and a 500 ms limit stays quiet through that.

At 350 ms you'd have been told shortly after ${release} shipped.`
  };
};

const normalize = (prompt: string) =>
  prompt
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[?.!]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();

const starts = (...prefixes: string[]) => {
  const expected = prefixes.map(normalize);
  return (prompt: string) => expected.some((prefix) => prompt.startsWith(prefix));
};
const pattern = (expression: RegExp) => (prompt: string) => expression.test(prompt);

// Patterns follow the questions the app itself offers, whose numbers move with
// the selected time range. Anything else gets the sign-up reply.
const recorded: Recorded[] = [
  {
    matches: pattern(
      /^(did payments-service v2\.14\.3 cause|what is behind) the high checkout error rate$/
    ),
    answer: () => regression
  },
  {
    matches: pattern(/^why is payments-service failing [\d.]+% of the time$/),
    answer: () => failing
  },
  {
    matches: pattern(/^why did p95 latency go from \S+ to \S+$/),
    answer: () => latency
  },
  {
    matches: pattern(/^what caused the error spike \S+ ago$/),
    answer: () => spike
  },
  {
    matches: pattern(/^what makes checkout-api take \S+ at p95$/),
    answer: () => slowService('checkout-api')
  },
  {
    matches: pattern(/^what changed in the last 24 hours$/),
    answer: () => lastDay
  },
  {
    matches: starts("Review this heartbeat's recent check-in history"),
    answer: () =>
      heartbeat(
        'heartbeat_reliability',
        'Billing sync reliability',
        'Read the check-in history',
        '**Yes, apart from one gap.** The job checks in every hour and the latest check-in was 18 minutes ago.\n\nIt missed one check-in about 19 hours ago and recovered 17 minutes later. One more landed late about 12 hours ago, inside the grace period.'
      )
  },
  {
    matches: starts("Review this heartbeat's expected interval"),
    answer: () =>
      heartbeat(
        'heartbeat_interval',
        'Billing sync interval',
        'Compared the schedule with check-ins',
        "**The settings fit the job.** It's expected every hour, and recent check-ins land an hour apart.\n\nThe 5 minute grace period covers a slow run without hiding a real miss. I'd only raise it if the sync regularly runs longer."
      )
  },
  {
    matches: starts('Review the notification destinations configured'),
    answer: () =>
      heartbeat(
        'heartbeat_notifications',
        'Who hears about a missed sync',
        'Read the notification settings',
        '**Two places:** the **#ops-alerts** Slack channel and **On-call email**.\n\nBoth are told when a check-in is more than 5 minutes late, and again when the job recovers.'
      )
  },
  {
    matches: starts("Review this rule's condition, filters"),
    answer: reviewRule
  },
  {
    matches: starts('Recommend a threshold based on recent metrics'),
    answer: threshold
  }
];

const getScoutAnswer = (
  prompt: string,
  context: ChatContextDescriptor | null = null
): ScoutAnswer | null => {
  const text = normalize(prompt);
  return recorded.find(({ matches }) => matches(text, context))?.answer(context) ?? null;
};

const getDemoQuestions = (preset = 'last_hour') => {
  const data = getHomePageData(new URL(`https://demo.orvo.sh/a/app_orvo/home?preset=${preset}`));
  return getHomeSuggestions({
    now: data.loadedAt,
    incidents: data.incidents,
    deployments: data.deploymentMarkers,
    metrics: data.traceMetrics,
    services: data.services
  });
};

export { getDemoQuestions, getScoutAnswer };
export type { ScoutAnswer };
