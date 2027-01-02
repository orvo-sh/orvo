<script lang="ts">
  import ScoutHome from '$lib/assets/product/scout-home.webp';
  import type { Pt } from '$lib/crayon/geometry';
  import Scribble from '$lib/crayon/scribble.svelte';
  import { PRO_PLAN, SCOUT_CREDIT_METER } from '$lib/pricing';
  import { OrvoLogo } from '@repo/components/icons/orvo-logo';
  import { Avatar, AvatarFallback } from '@repo/components/ui/avatar';
  import { Card } from '@repo/components/ui/card';
  import { Kbd } from '@repo/components/ui/kbd';
  import { IconChartLine, IconPencil } from '@tabler/icons-svelte';
  import ScoutFindPreview from '../../(home)/_components/scout-section/scout-find-preview.svelte';
  import { minuteByMinute } from '../_components/checkout-hour';
  import FeatureCard from '../_components/feature-card.svelte';
  import LineChart from '../_components/line-chart.svelte';
  import ProductClose from '../_components/product-close.svelte';
  import ProductHead from '../_components/product-head.svelte';
  import ProductHero from '../_components/product-hero.svelte';
  import ScoutExchange from '../_components/scout-exchange.svelte';
  import SectionIntro from '../_components/section-intro.svelte';
  import SlackWindow from '../_components/slack-window.svelte';
  import TextLink from '../_components/text-link.svelte';
  import ApproveAction from './_components/approve-action.svelte';
  import AskScout from './_components/ask-scout.svelte';

  // Goes round once to look at things properly.
  const wide: Pt[] = [
    [2700, 420],
    [2000, 450],
    [1600, 420],
    [1400, 430],
    [1230, 420],
    [1100, 370],
    [1020, 300],
    [1016, 214],
    [1082, 150],
    [1178, 146],
    [1248, 204],
    [1248, 294],
    [1170, 370],
    [1030, 446],
    [840, 520],
    [560, 590],
    [260, 580],
    [40, 560],
    [-300, 590],
    [-1300, 600]
  ];
  const ground: Pt[] = [
    [2700, 420],
    [2000, 450],
    [1600, 420],
    [1400, 430],
    [1250, 420],
    [1130, 400],
    [1030, 446],
    [840, 520],
    [560, 590],
    [260, 580],
    [40, 560],
    [-300, 590],
    [-1300, 600]
  ];
  const narrow: Pt[] = [
    [1300, 480],
    [500, 476],
    [380, 500],
    [300, 516],
    [220, 552],
    [130, 590],
    [20, 598],
    [-100, 600],
    [-800, 610]
  ];

  // The worked example in the Scout docs: 10,000 tokens read, 1,000 written.
  const exampleCredits = Math.ceil(
    (10_000 + SCOUT_CREDIT_METER.outputWeight * 1_000) * SCOUT_CREDIT_METER.multiplier
  );
  const allowances = [
    {
      value: PRO_PLAN.includedScoutCredits.toLocaleString('en-US'),
      label: 'Scout credits every month'
    },
    {
      value: `${exampleCredits} credits`,
      label: 'For a question that reads 10,000 tokens and writes 1,000'
    },
    {
      value: `$${PRO_PLAN.scoutOveragePerThousandCredits}`,
      label: 'Per 1,000 extra credits, if you turn overages on'
    },
    { value: 'Unlimited', label: 'Team members' }
  ];
  const latency = minuteByMinute(0.174, 1.82, 0.02, 1).slice(0, 41);
  const thread = [
    { name: 'Decie', text: 'is anything else affected?', mention: true },
    {
      name: 'Orvo',
      text: 'No, only checkout. Inventory and shipping look normal. Payments is out of database connections.'
    },
    { name: 'Decie', text: 'Thanks, rolling back v2.14.3 now.' }
  ];
</script>

<ProductHead
  slug="scout-ai"
  title="Scout AI: investigate production with your telemetry"
  description="Ask Scout AI what’s happening in production. It searches your logs, traces, metrics, and deployments, then answers with evidence you can check."
/>

<main>
  <ProductHero
    title="Ask what’s happening in production."
    intro="Scout AI searches your logs, traces, metrics, and deployments, then gives you an answer with the evidence behind it."
    placement="scout"
    docs="/docs/product/scout"
    seed={3}
    wide={{ knots: wide, ground }}
    narrow={{ knots: narrow }}
    image={{
      src: ScoutHome,
      alt: 'The Orvo home page, with a question about a failing checkout typed into Scout above open incidents, dashboards, and health charts',
      width: 2880,
      height: 1620,
      phone: [215, -56]
    }}
  />

  <section aria-labelledby="ask-heading" class="py-14 md:py-20">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <SectionIntro id="ask-heading" title="Get an answer you can check.">
        Scout shows you where it looked and links to the traces, logs, and deployments it used. Try
        one of the questions below.
      </SectionIntro>
      <div class="mt-9"><AskScout /></div>
    </div>
  </section>

  <section aria-labelledby="places-heading" class="py-14 md:py-20">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <SectionIntro id="places-heading" title="Scout is there wherever you’re working.">
        Start from Home, ask about the record you have open, or bring Scout into a Slack thread.
      </SectionIntro>
      <div class="mt-9 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-12">
        <FeatureCard class="lg:col-span-7" title="Ask without losing context">
          {#snippet visual()}
            <ScoutExchange question="Why did this take so long?" about="POST /v1/checkout">
              It waited <strong class="font-medium">1.80 seconds</strong> for a database connection
              in
              <strong class="font-medium">payments</strong>, then failed. All 20 connections were
              already in use.
            </ScoutExchange>
          {/snippet}
          Open Scout from a log, trace, metric, deployment, heartbeat, or incident. You don’t need to
          copy IDs or explain what you’re looking at.
        </FeatureCard>
        <FeatureCard class="lg:col-span-5" title="Find things by describing them">
          {#snippet visual()}<ScoutFindPreview />{/snippet}
          Press <Kbd>F</Kbd> and say what you need. Scout takes you to the right page with the filters
          already set.
        </FeatureCard>
        <FeatureCard class="lg:col-span-5" title="Build dashboards and alerts together">
          {#snippet visual()}
            <ScoutExchange question="Add payment latency next to the error rate.">
              <ul class="text-muted-foreground space-y-2">
                <li class="flex items-center gap-2">
                  <IconChartLine class="size-3.5 shrink-0" aria-hidden="true" />Added dashboard
                  panel
                </li>
                <li class="flex items-center gap-2">
                  <IconPencil class="size-3.5 shrink-0" aria-hidden="true" />Saved dashboard
                </li>
              </ul>
              <Card class="mt-3 gap-0 p-4 shadow-xs">
                <p class="flex items-baseline justify-between gap-3">
                  <span class="font-medium">Payments p95 latency</span>
                  <span class="text-base font-semibold tabular-nums">1.82 s</span>
                </p>
                <LineChart
                  class="mt-4 h-32"
                  label="Payments p95 latency, rising when v2.14.3 was deployed at 14:24"
                  series={[
                    {
                      name: 'p95 latency',
                      values: latency,
                      color: 'var(--color-primary)',
                      fill: true
                    }
                  ]}
                  max={2}
                  ticks={[0, 1, 2]}
                  format={(value) => `${value.toFixed(value % 1 ? 2 : 0)}s`}
                  times={['14:00', '14:20', '14:40']}
                  marker={{ at: 24 / 40 }}
                />
              </Card>
            </ScoutExchange>
          {/snippet}
          Describe the change you want and watch Scout make it in the editor.
        </FeatureCard>
        <FeatureCard
          class="lg:col-span-7"
          title="Investigate in Slack"
          link={{ href: '/docs/integrations/slack', label: 'Explore Slack' }}
        >
          {#snippet visual()}
            <SlackWindow
              channel="ops-alerts"
              label="Example Slack thread where Orvo answers a question about an incident"
              class="h-full"
            >
              {#each thread as message, i (i)}
                <div class="flex gap-2.5 text-sm">
                  {#if message.name === 'Orvo'}
                    <span class="bg-muted grid size-9 shrink-0 place-items-center rounded-md">
                      <OrvoLogo class="size-6" alt="" />
                    </span>
                  {:else}
                    <Avatar class="size-9 shrink-0 rounded-md" aria-hidden="true">
                      <AvatarFallback id="user_demo" class="rounded-md text-xs font-medium"
                        >DF</AvatarFallback
                      >
                    </Avatar>
                  {/if}
                  <div class="min-w-0">
                    <p class="leading-none font-semibold">{message.name}</p>
                    <p class="mt-1.5 leading-relaxed">
                      {#if message.mention}<span class="text-primary bg-primary/10 rounded px-1"
                          >@Orvo</span
                        >{/if}
                      {message.text}
                    </p>
                  </div>
                </div>
              {/each}
            </SlackWindow>
          {/snippet}
          Mention Orvo in a channel, or ask about an alert as soon as it arrives.
        </FeatureCard>
      </div>
    </div>
  </section>

  <section aria-labelledby="approve-heading" class="relative overflow-hidden py-14 md:py-20">
    <div
      class="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-x-16 gap-y-10 px-3 md:px-6 lg:grid-cols-2"
    >
      <div class="relative z-10">
        <SectionIntro id="approve-heading" title="You approve the changes that matter.">
          Scout can look through your telemetry by itself. Before it creates an alert rule, pauses a
          heartbeat, or resolves an incident, it asks you first.
        </SectionIntro>
        <p class="text-secondary-foreground mt-4 text-lg leading-relaxed">
          It can’t deploy code or make changes to your infrastructure.
        </p>
        <TextLink href="/docs/product/scout" class="mt-5">See what Scout can do</TextLink>
      </div>
      <div class="relative">
        <Scribble
          size={[760, 520]}
          color="color-mix(in oklab, var(--color-crayon-1) 72%, white)"
          w={46}
          seed={2}
          class="absolute -right-[16%] -bottom-[34%] w-[92%]"
        />
        <ApproveAction />
      </div>
    </div>
  </section>

  <section aria-labelledby="credits-heading" class="py-14 md:py-20">
    <div
      class="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-x-16 gap-y-10 px-3 md:px-6 lg:grid-cols-[0.85fr_1.15fr]"
    >
      <div>
        <SectionIntro id="credits-heading" title="Included in your plan.">
          Scout uses credits, and Orvo Pro includes some every month. Questions that need more
          digging use more of them.
        </SectionIntro>
        <TextLink href="/pricing" class="mt-5">See full pricing</TextLink>
      </div>
      <dl class="grid grid-cols-2">
        {#each allowances as allowance (allowance.label)}
          <div class="border-border border-b py-5 odd:pr-3 even:pl-3 lg:odd:pr-5 lg:even:pl-5">
            <dd class="text-2xl leading-none font-medium tracking-tight tabular-nums">
              {allowance.value}
            </dd>
            <dt class="text-muted-foreground mt-1.5 text-base leading-snug">{allowance.label}</dt>
          </div>
        {/each}
      </dl>
    </div>
  </section>

  <ProductClose
    slug="scout-ai"
    heading="Questions about Scout"
    placement="scout_cta"
    next={['mcp-server', 'alerting', 'log-management']}
    questions={[
      {
        question: 'What can Scout see?',
        answer:
          'The app you have open in Orvo, including its logs, traces, metrics, deployments, incidents, alert rules, heartbeats, and dashboards. It can’t see your source code.'
      },
      {
        question: 'Is my data used to train AI models?',
        answer:
          'No. Orvo does not train AI models on customer data and does not permit its AI providers to train on it.'
      },
      {
        question: 'Where is my data sent when I use Scout?',
        answer:
          'Your question and the telemetry needed to answer it may be sent to OpenAI to generate a response. None of this happens unless someone in your organisation uses Scout.'
      },
      {
        question: 'Can Scout get things wrong?',
        answer:
          'Yes, like any AI. That’s why it links to the evidence it used, so you can check it before you act.'
      },
      {
        question: 'What happens when I run out of credits?',
        answer:
          'Scout stops until your next billing period, unless you’ve turned on overages. You can set a monthly budget for them. The rest of Orvo keeps working.'
      },
      {
        question: 'Can I use my own AI agent instead?',
        answer:
          'Yes. Connect Claude Code, Codex, Cursor, or another MCP client to give it read-only access to your telemetry.'
      }
    ]}
  />
</main>
