<script lang="ts">
  import AlertRule from '$lib/assets/product/alert-rule.webp';
  import type { Pt } from '$lib/crayon/geometry';
  import Scribble from '$lib/crayon/scribble.svelte';
  import { OrvoLogo } from '@repo/components/icons/orvo-logo';
  import FeatureCard from '../_components/feature-card.svelte';
  import { codeLines } from '../_components/code-lines';
  import ProductClose from '../_components/product-close.svelte';
  import ProductHead from '../_components/product-head.svelte';
  import ProductHero from '../_components/product-hero.svelte';
  import SectionIntro from '../_components/section-intro.svelte';
  import SlackMessage from '../_components/slack-message.svelte';
  import SlackWindow from '../_components/slack-window.svelte';
  import TextLink from '../_components/text-link.svelte';
  import ThresholdTuner from './_components/threshold-tuner.svelte';

  // One hump over the line, then back to normal.
  const wide: Pt[] = [
    [-1300, 590],
    [-300, 600],
    [150, 580],
    [500, 574],
    [720, 540],
    [840, 440],
    [910, 290],
    [990, 168],
    [1090, 126],
    [1190, 168],
    [1262, 290],
    [1330, 420],
    [1440, 486],
    [1700, 500],
    [2700, 490]
  ];
  const narrow: Pt[] = [
    [-800, 606],
    [-100, 610],
    [40, 606],
    [110, 580],
    [160, 528],
    [214, 486],
    [262, 480],
    [312, 506],
    [360, 556],
    [430, 590],
    [1300, 600]
  ];

  const payload = codeLines(`{
  "type": "alert.opened",
  "rule": { "name": "High checkout error rate" },
  "evaluation": { "observedValue": 2.24 },
  "recentDeployment": {
    "service": "payments-service",
    "version": "v2.14.3"
  }
}`);
  // Keeps line breaks when the code is copied by hand.
  const NEWLINE = '\n';
</script>

<ProductHead
  slug="alerting"
  title="Alerting for OpenTelemetry metrics"
  description="Set thresholds on errors, latency, or any metric you send. Orvo opens an incident and notifies your team through Slack, email, or webhooks."
/>

<main>
  <ProductHero
    title="Hear about it before your customers do."
    intro="Set a threshold on errors, latency, or any metric you send. When it’s crossed, Orvo opens an incident and lets your team know."
    placement="alerting"
    docs="/docs/product/alerts"
    seed={4}
    wide={{ knots: wide }}
    narrow={{ knots: narrow }}
    image={{
      src: '/docs/screenshots/product/incidents.webp',
      alt: 'An open incident in Orvo for a high checkout error rate, with its timeline, related signals, and the deployment from two minutes before',
      width: 2880,
      height: 1800,
      phone: [235, -40]
    }}
  />

  <section aria-labelledby="tune-heading" class="py-14 md:py-20">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <SectionIntro id="tune-heading" title="Choose what’s worth waking up for.">
        This hour had a one-minute blip at 14:09 and a bad release at 14:24. Move the threshold and
        see which of them opens an incident.
      </SectionIntro>
      <div class="mt-9"><ThresholdTuner /></div>
    </div>
  </section>

  <section aria-labelledby="rule-heading" class="relative overflow-hidden py-14 md:py-20">
    <div
      class="mx-auto grid w-full max-w-6xl items-center gap-x-14 gap-y-10 px-3 md:px-6 lg:grid-cols-[0.78fr_1.22fr]"
    >
      <div class="relative z-10">
        <SectionIntro id="rule-heading" title="Start with two rules already in place.">
          Every new app comes with alerts for a high error rate and slow requests. Adjust them, or
          create your own for a single service, environment, or attribute.
        </SectionIntro>
        <p class="text-secondary-foreground mt-4 text-lg leading-relaxed">
          You can also describe the alert you want, and Scout AI will fill in the rule for you to
          review.
        </p>
        <TextLink href="/docs/guides/create-useful-alerts" class="mt-5"
          >Learn to create useful alerts</TextLink
        >
      </div>
      <div class="relative">
        <Scribble
          size={[760, 520]}
          color="color-mix(in oklab, var(--color-crayon-1) 72%, white)"
          w={46}
          seed={3}
          class="absolute -right-[12%] -bottom-[24%] w-[86%]"
        />
        <!-- The form itself, without the app around it. -->
        <div
          class="border-foreground/20 bg-card relative aspect-[5/4] overflow-hidden rounded-xl border shadow-[0_18px_50px_-22px_rgba(16,23,34,0.3)] sm:aspect-[8/5]"
        >
          <img
            src={AlertRule}
            alt="The Orvo rule editor, set to alert when average error rate is greater than 2 percent over 5 minutes"
            width="2880"
            height="1720"
            loading="lazy"
            class="absolute top-0 -left-[25.5%] w-[152%] max-w-none max-sm:-left-[36%] max-sm:w-[205%]"
          />
        </div>
      </div>
    </div>
  </section>

  <section aria-labelledby="notify-heading" class="py-14 md:py-20">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <SectionIntro id="notify-heading" title="Notify your team where they already work.">
        Each notification includes what crossed the threshold and any deployment from the two hours
        before.
      </SectionIntro>
      <div class="mt-9 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:grid-rows-[auto_auto_auto_auto]">
        <FeatureCard
          class="lg:col-span-7 lg:row-span-4 lg:grid-rows-[1fr_auto]"
          title="Slack"
          link={{ href: '/docs/integrations/slack', label: 'Explore Slack' }}
        >
          {#snippet visual()}
            <SlackWindow
              channel="ops-alerts"
              label="Example Orvo messages in Slack: an incident opening, then resolving"
              class="h-full"
            >
              <SlackMessage
                status="Incident opened"
                title="High checkout error rate"
                time="14:26"
                fields={[
                  ['Metric', '$request.error_rate'],
                  ['Observed', '2.24'],
                  ['Threshold', 'gt 2 over 5m'],
                  ['Recent deployment', 'payments-service v2.14.3 (production) by Alex Rivera']
                ]}
              />
              <SlackMessage
                resolved
                status="Resolved"
                title="High checkout error rate"
                time="14:47"
                fields={[
                  ['Metric', '$request.error_rate'],
                  ['Observed', '0.61']
                ]}
              />
            </SlackWindow>
          {/snippet}
          Resolve an incident or ask Scout about it without leaving the channel.
        </FeatureCard>

        <FeatureCard
          class="lg:col-span-5"
          title="Email"
          link={{ href: '/docs/integrations/email', label: 'Explore email' }}
        >
          {#snippet visual()}
            <div class="bg-background rounded-xl border text-sm">
              <div class="flex items-center gap-2.5 border-b px-4 py-3">
                <span class="bg-muted grid size-8 shrink-0 place-items-center rounded-lg">
                  <OrvoLogo class="size-5" alt="" />
                </span>
                <div class="min-w-0 leading-snug">
                  <p class="truncate font-medium">Alert opened: High checkout error rate</p>
                  <p class="text-muted-foreground truncate">to oncall@cartlane.example</p>
                </div>
              </div>
              <dl class="grid grid-cols-[auto_1fr] gap-x-5 gap-y-1 px-4 py-3">
                <dt class="text-muted-foreground">Observed value</dt>
                <dd class="tabular-nums">2.24</dd>
                <dt class="text-muted-foreground">Threshold</dt>
                <dd class="tabular-nums">&gt; 2</dd>
                <dt class="text-muted-foreground">Window</dt>
                <dd class="tabular-nums">5m</dd>
              </dl>
            </div>
          {/snippet}
          Send alerts to up to five people on each destination.
        </FeatureCard>

        <FeatureCard
          class="lg:col-span-5"
          title="Webhooks"
          link={{ href: '/docs/integrations/webhooks', label: 'Explore webhooks' }}
        >
          {#snippet visual()}
            <pre
              class="bg-background overflow-x-auto rounded-xl border px-4 py-3 font-mono text-[0.8rem] leading-6"><code
                >{#each payload as line, i (i)}{#each line.parts as part, j (j)}<span
                      class={part.class}>{part.text}</span
                    >{/each}{NEWLINE}{/each}</code
              ></pre>
          {/snippet}
          Send JSON to PagerDuty, Opsgenie, or your own endpoint.
        </FeatureCard>
      </div>
    </div>
  </section>

  <ProductClose
    slug="alerting"
    heading="Questions about alerts"
    placement="alerting_cta"
    next={['heartbeat-monitoring', 'scout-ai', 'metrics-monitoring']}
    questions={[
      {
        question: 'What can I set an alert on?',
        answer:
          'Any OpenTelemetry metric you send, plus request count, errors, error rate, and latency, which Orvo calculates from your traces.'
      },
      {
        question: 'How quickly will I be notified?',
        answer:
          'Orvo checks every rule once a minute. Your rule’s time window decides how long a problem needs to last, from 1 minute to 24 hours.'
      },
      {
        question: 'How do I avoid noisy alerts?',
        answer:
          'Use a longer window so short blips don’t count, and limit the rule to the services or environments you care about. Each rule only opens one incident at a time, and you choose how often to be reminded while it’s open.'
      },
      {
        question: 'Does Orvo tell me when the problem is over?',
        answer:
          'Yes. When the metric returns to normal, Orvo resolves the incident and sends a recovery notification.'
      },
      {
        question: 'What happens if my telemetry stops arriving?',
        answer:
          'The rule shows that it has no data. Orvo won’t open or resolve an incident without data to check. Use a heartbeat to find out when a job or process goes quiet.'
      },
      {
        question: 'Does Orvo have on-call schedules?',
        answer:
          'Not at the moment. If you need schedules and escalations, send alerts to PagerDuty or Opsgenie with a webhook.'
      }
    ]}
  />
</main>
