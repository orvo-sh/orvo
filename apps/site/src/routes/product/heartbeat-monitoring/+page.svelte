<script lang="ts">
  import Heartbeat from '$lib/assets/product/heartbeat.webp';
  import type { Pt } from '$lib/crayon/geometry';
  import CodeTabs from '../_components/code-tabs.svelte';
  import ProductClose from '../_components/product-close.svelte';
  import ProductHead from '../_components/product-head.svelte';
  import ProductHero from '../_components/product-hero.svelte';
  import SectionIntro from '../_components/section-intro.svelte';
  import TextLink from '../_components/text-link.svelte';
  import MissedNight from './_components/missed-night.svelte';

  // A pulse.
  const wide: Pt[] = [
    [-1300, 610],
    [-300, 600],
    [120, 606],
    [420, 580],
    [610, 500],
    [720, 440],
    [806, 408],
    [866, 330],
    [904, 220],
    [950, 142],
    [1010, 120],
    [1070, 146],
    [1108, 230],
    [1136, 340],
    [1176, 412],
    [1230, 424],
    [1282, 372],
    [1340, 318],
    [1440, 304],
    [2700, 300]
  ];
  const narrow: Pt[] = [
    [-800, 620],
    [-100, 616],
    [30, 604],
    [96, 574],
    [138, 540],
    [164, 498],
    [200, 474],
    [240, 484],
    [264, 524],
    [298, 554],
    [340, 540],
    [390, 516],
    [1300, 500]
  ];

  const url = 'https://ingest.orvo.sh/v1/heartbeats/YOUR_TOKEN';
  const snippets = [
    {
      label: 'Cron',
      code: `0 2 * * * /usr/local/bin/billing-sync «&& curl -fsS -X POST ${url}»`,
      note: 'The && matters. If the job fails, the ping is never sent.'
    },
    {
      label: 'GitHub Actions',
      code: `steps:
  - run: ./billing-sync.sh
  «- run: curl -fsS -X POST "$HEARTBEAT_URL"
    env:
      HEARTBEAT_URL: \${{ secrets.HEARTBEAT_URL }}»`,
      note: 'Later steps are skipped when an earlier one fails, so a broken run stays quiet.'
    },
    {
      label: 'Kubernetes',
      code: `containers:
  - name: billing-sync
    image: cartlane/billing-sync
    command: ["/bin/sh", "-c"]
    args:
      - billing-sync «&& curl -fsS -X POST "$HEARTBEAT_URL"»`,
      note: 'Your image needs a shell and curl for this. If it has neither, ping from your code.'
    },
    {
      label: 'Python',
      code: `import os
import urllib.request

sync_billing()
«urllib.request.urlopen(os.environ["HEARTBEAT_URL"], timeout=10)»`,
      note: 'Put the ping last. An exception before it means no check-in.'
    },
    {
      label: 'Node.js',
      code: `await syncBilling();
«await fetch(process.env.HEARTBEAT_URL, { method: 'POST' });»`,
      note: 'Put the ping last. An error before it means no check-in.'
    }
  ];

  const jobs = [
    {
      name: 'Database backup',
      every: 'Every 6 hours',
      why: 'You find out it stopped on the day you need to restore.',
      late: [],
      missed: [21]
    },
    {
      name: 'Billing sync',
      every: 'Every night',
      why: 'Customers aren’t charged, and nothing looks broken.',
      late: [9],
      missed: []
    },
    {
      name: 'Queue worker',
      every: 'Every minute',
      why: 'It’s still running. It just isn’t doing anything.',
      late: [],
      missed: [27, 28, 29]
    },
    {
      name: 'Certificate renewal',
      every: 'Every 30 days',
      why: 'Nobody thinks about it until the site won’t load.',
      late: [],
      missed: []
    }
  ];
</script>

<ProductHead
  slug="heartbeat-monitoring"
  title="Cron job and heartbeat monitoring"
  description="Know when a cron job, backup, or queue worker doesn’t run. Add one ping to the end of the job and get told in Slack, email, or a webhook when it’s missing."
/>

<main>
  <ProductHero
    title="Know when a job doesn’t run."
    intro="Heartbeat monitoring for cron jobs, backups, and queue workers. The job pings Orvo when it finishes. If the ping doesn’t come, you hear about it."
    placement="heartbeats"
    docs="/docs/product/heartbeats"
    seed={6}
    wide={{ knots: wide, w: 21 }}
    narrow={{ knots: narrow, w: 11 }}
    image={{
      src: Heartbeat,
      alt: 'A nightly billing sync in Orvo with 30 days of check-ins, one late, one missed, and a recovery two days ago',
      width: 2880,
      height: 1720,
      phone: [235, -40]
    }}
  />

  <section aria-labelledby="night-heading" class="py-14 md:py-20">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <SectionIntro id="night-heading" title="Late is fine. Missing isn’t.">
        Jobs drift, so each one gets a grace period. This is the night a billing sync didn’t check
        in.
      </SectionIntro>
      <div class="mt-9"><MissedNight /></div>
    </div>
  </section>

  <section aria-labelledby="line-heading" class="py-14 md:py-20">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <div class="grid items-end gap-x-16 gap-y-5 lg:grid-cols-2">
        <SectionIntro id="line-heading" title="One request at the end of the job." />
        <p class="text-secondary-foreground max-w-150 text-lg leading-relaxed">
          Each job gets its own address. Send it a GET or POST when the work is done. There’s no
          agent to install and no header to set.
        </p>
      </div>
      <CodeTabs {snippets} label="Where the job runs" class="mt-9" />
      <TextLink href="/docs/guides/monitor-a-cron-job" class="mt-6">Follow the setup guide</TextLink
      >
    </div>
  </section>

  <section aria-labelledby="jobs-heading" class="py-14 md:py-20">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <SectionIntro id="jobs-heading" title="Watch the ones that fail without a sound.">
        An error shows up in your logs. A job that never started doesn’t show up anywhere.
      </SectionIntro>
      <ul class="border-foreground/20 mt-10 border-t">
        {#each jobs as job (job.name)}
          <li
            class="border-foreground/20 grid items-center gap-x-10 gap-y-3 border-b py-6 lg:grid-cols-[minmax(0,1fr)_30rem]"
          >
            <div>
              <h3 class="flex flex-wrap items-baseline gap-x-3 text-2xl font-medium tracking-tight">
                {job.name}
                <span class="text-muted-foreground text-base font-normal tracking-normal"
                  >{job.every}</span
                >
              </h3>
              <p class="text-secondary-foreground mt-1 text-lg leading-relaxed">{job.why}</p>
            </div>
            <div
              class="flex h-8 gap-[3px] sm:gap-1"
              role="img"
              aria-label={job.missed.length
                ? `${job.missed.length} of the last 30 check-ins missed`
                : job.late.length
                  ? 'One late check-in in the last 30'
                  : 'All of the last 30 check-ins arrived'}
            >
              {#each { length: 30 }, i (i)}
                <span
                  class={[
                    'min-w-0 flex-1 rounded-[3px]',
                    (job.missed as number[]).includes(i)
                      ? 'bg-destructive'
                      : (job.late as number[]).includes(i)
                        ? 'bg-amber-500'
                        : 'bg-emerald-600/55'
                  ]}
                ></span>
              {/each}
            </div>
          </li>
        {/each}
      </ul>
      <p class="text-muted-foreground mt-3 text-sm">
        Example history, the last 30 check-ins for each job.
      </p>
    </div>
  </section>

  <ProductClose
    slug="heartbeat-monitoring"
    heading="Questions about heartbeats"
    placement="heartbeats_cta"
    next={['alerting', 'log-management', 'scout-ai']}
    questions={[
      {
        question: 'How often can a job check in?',
        answer:
          'Anything from every second to every 30 days, with a grace period of up to 30 days. Orvo looks for overdue jobs once a minute.'
      },
      {
        question: 'I just created a monitor. Why is it quiet?',
        answer:
          'It starts watching after the first check-in, so you aren’t told about a job you haven’t wired up yet. Run the job once, or send the request yourself.'
      },
      {
        question: 'Can I pause it for maintenance?',
        answer:
          'Yes. Pausing also closes any open incident, without sending a recovery message. Check in around the time you resume so it doesn’t look overdue.'
      },
      {
        question: 'Can I report that a job failed?',
        answer:
          'A heartbeat only means “it finished”. To see why a job failed, send its logs or traces to Orvo as well.'
      }
    ]}
  />
</main>
