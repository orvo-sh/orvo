<script lang="ts">
  import type { Pt } from '$lib/crayon/geometry';
  import Doodle from '$lib/crayon/doodle.svelte';
  import { PRO_PLAN, SCOUT_CREDIT_METER } from '$lib/pricing';
  import { SlackIcon } from '@repo/components/icons/slack';
  import { Kbd } from '@repo/components/ui/kbd';
  import { IconSparkles2 } from '@tabler/icons-svelte';
  import ProductClose from '../_components/product-close.svelte';
  import ProductHead from '../_components/product-head.svelte';
  import ProductHero from '../_components/product-hero.svelte';
  import SectionIntro from '../_components/section-intro.svelte';
  import TextLink from '../_components/text-link.svelte';
  import WashBand from '../_components/wash-band.svelte';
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

  const places = [
    {
      title: 'On the thing you’re looking at',
      text: 'Open Scout from a log, trace, metric, release, heartbeat, or incident. It already knows which one, so you can just say “why?”'
    },
    {
      title: 'While you build',
      text: 'In a dashboard or an alert rule, Scout edits it in front of you. Ask for a panel and watch it appear.'
    }
  ];
</script>

<ProductHead
  slug="scout-ai"
  title="Scout AI: ask your telemetry what broke"
  description="Ask a question in plain words. Scout AI reads your logs, traces, metrics, and releases, then answers with evidence you can open and check."
/>

<main>
  <ProductHero
    title="Ask what broke. Get the evidence."
    intro="Scout AI reads your logs, traces, metrics, and releases, then tells you what it found and shows you where."
    placement="scout"
    docs="/docs/product/scout"
    seed={3}
    wide={{ knots: wide, ground }}
    narrow={{ knots: narrow }}
    image={{
      src: '/docs/screenshots/product/scout-checkout.webp',
      alt: 'Scout open beside a failed checkout trace in Orvo, explaining that the payments database pool ran out of connections',
      width: 2810,
      height: 1600,
      phone: [235, -135]
    }}
  />

  <section aria-labelledby="ask-heading" class="py-14 md:py-20">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <SectionIntro id="ask-heading" title="Every answer shows its work.">
        You shouldn’t have to take an AI’s word for it. Scout links the traces, logs, and releases
        behind what it says, so you can check before you act.
      </SectionIntro>
      <div class="mt-10"><AskScout /></div>
    </div>
  </section>

  <WashBand labelledby="approve-heading" seed={11}>
    <div class="grid grid-cols-1 items-center gap-x-16 gap-y-10 lg:grid-cols-[0.85fr_1.15fr]">
      <div>
        <SectionIntro id="approve-heading" title="It asks before it acts.">
          Reading your telemetry needs no permission. To create a rule, pause a monitor, or resolve
          an incident, Scout stops and waits for you to say yes.
        </SectionIntro>
        <p class="text-secondary-foreground mt-4 text-lg leading-relaxed">
          It can’t deploy, roll back, or touch your servers.
        </p>
      </div>
      <ApproveAction />
    </div>
  </WashBand>

  <section aria-labelledby="places-heading" class="pb-14 md:pb-20">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <SectionIntro id="places-heading" title="There when you need it." />
      <ul class="border-foreground/20 mt-9 grid border-t md:grid-cols-2">
        {#each places as place, i (place.title)}
          <li
            class={['border-foreground/20 border-b py-7', i ? 'md:border-l md:pl-10' : 'md:pr-10']}
          >
            <h3 class="text-2xl font-medium tracking-tight">{place.title}</h3>
            <p class="text-secondary-foreground mt-2 text-lg leading-relaxed text-pretty">
              {place.text}
            </p>
          </li>
        {/each}
        <li class="border-foreground/20 border-b py-7 md:pr-10">
          <h3 class="flex items-center gap-2.5 text-2xl font-medium tracking-tight">
            In Slack <SlackIcon class="size-5" alt="" />
          </h3>
          <p class="text-secondary-foreground mt-2 text-lg leading-relaxed text-pretty">
            Mention @Orvo in a channel, or press Ask Scout on an alert. The answer lands in the
            thread, where everyone can see it.
          </p>
          <TextLink href="/docs/integrations/slack" class="mt-4">Connect Slack</TextLink>
        </li>
        <li class="border-foreground/20 border-b py-7 md:border-l md:pl-10">
          <h3 class="flex items-center gap-2.5 text-2xl font-medium tracking-tight">
            From anywhere <Kbd class="h-7 min-w-7 text-sm">F</Kbd>
          </h3>
          <p class="text-secondary-foreground mt-2 text-lg leading-relaxed text-pretty">
            Press F and say where you want to go. You land on the right page with the filters set.
          </p>
          <p
            class="border-foreground/20 mt-4 flex items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-base"
          >
            <IconSparkles2 class="text-primary size-4.5 shrink-0" aria-hidden="true" />
            Show the slowest traces from this morning
          </p>
        </li>
      </ul>
    </div>
  </section>

  <section aria-labelledby="credits-heading" class="py-14 md:py-20">
    <div
      class="mx-auto grid w-full max-w-6xl items-center gap-x-16 gap-y-8 px-3 md:px-6 lg:grid-cols-2"
    >
      <div>
        <SectionIntro id="credits-heading" title="You can see what it costs.">
          Scout runs on credits. A question where it reads 10,000 tokens and writes 1,000 uses {exampleCredits}
          of them. Longer digs use more.
        </SectionIntro>
      </div>
      <dl class="border-foreground/20 border-t tabular-nums">
        {#each [[PRO_PLAN.includedScoutCredits.toLocaleString('en-US'), 'credits included every month'], [`$${PRO_PLAN.scoutOveragePerThousandCredits}`, 'for each extra 1,000, only if you turn it on']] as [value, label], i (label)}
          <div class="border-foreground/20 flex items-center gap-5 border-b py-5">
            <dt class="text-secondary-foreground order-2 text-lg leading-snug">{label}</dt>
            <dd class="order-1 min-w-36 text-5xl font-medium tracking-tighter">{value}</dd>
            {#if !i}
              <dd class="order-3 ml-auto" aria-hidden="true">
                <Doodle name="sparkle" color="yellow" fill class="size-11" />
              </dd>
            {/if}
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
        question: 'Is my data used to train AI models?',
        answer:
          'No. Orvo doesn’t train models on customer data, and doesn’t let its AI providers do so either.'
      },
      {
        question: 'Where does my data go when I ask something?',
        answer:
          'Your question and the telemetry needed to answer it may be sent to OpenAI to generate the reply. If you don’t use Scout, that doesn’t happen.'
      },
      {
        question: 'Can Scout be wrong?',
        answer:
          'Yes. It’s good at finding where to look, and it can still misread what it finds. That’s why each answer links to the records behind it.'
      },
      {
        question: 'Can I use my own AI agent instead?',
        answer:
          'Yes. Connect Claude Code, Codex, Cursor, or another MCP client and it can read the same logs, traces, and metrics. Changes stay with Scout, because MCP access is read-only.'
      }
    ]}
  />
</main>
