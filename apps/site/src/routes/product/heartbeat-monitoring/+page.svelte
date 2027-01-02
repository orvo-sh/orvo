<script lang="ts">
  import Heartbeat from '$lib/assets/product/heartbeat.webp';
  import type { Pt } from '$lib/crayon/geometry';
  import { GitHubIcon } from '@repo/components/icons/github';
  import { NodejsIcon } from '@repo/components/icons/nodejs';
  import { PythonIcon } from '@repo/components/icons/python';
  import { Card } from '@repo/components/ui/card';
  import { IconBox, IconTerminal2 } from '@tabler/icons-svelte';
  import CodeTabs from '../_components/code-tabs.svelte';
  import ProductClose from '../_components/product-close.svelte';
  import ProductHead from '../_components/product-head.svelte';
  import ProductHero from '../_components/product-hero.svelte';
  import SectionIntro from '../_components/section-intro.svelte';
  import TextLink from '../_components/text-link.svelte';
  import MissedCheckIn from './_components/missed-check-in.svelte';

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

  const snippets = [
    {
      label: 'Cron',
      icon: IconTerminal2,
      code: `«HEARTBEAT_URL=https://ingest.orvo.sh/v1/heartbeats/YOUR_TOKEN»

# Every night at 02:00
0 2 * * * billing-sync «&& curl -fsS -X POST "$HEARTBEAT_URL"»`,
      note: 'The && means the request is only sent when the job succeeds.'
    },
    {
      label: 'GitHub Actions',
      icon: GitHubIcon,
      code: `steps:
  - run: ./billing-sync.sh
  «- run: curl -fsS -X POST "$HEARTBEAT_URL"
    env:
      HEARTBEAT_URL: \${{ secrets.HEARTBEAT_URL }}»`,
      note: 'GitHub skips this step if an earlier one fails, so Orvo won’t receive a check-in.'
    },
    {
      label: 'Kubernetes',
      icon: IconBox,
      code: `containers:
  - name: billing-sync
    image: cartlane/billing-sync
    command: ["/bin/sh", "-c"]
    args:
      - billing-sync «&& curl -fsS -X POST "$HEARTBEAT_URL"»`,
      note: 'Your image needs a shell and curl. If it has neither, send the request from your code.'
    },
    {
      label: 'Python',
      icon: PythonIcon,
      code: `import os
import urllib.request

sync_billing()
«urllib.request.urlopen(os.environ["HEARTBEAT_URL"], timeout=10)»`,
      note: 'Keep the request last, so an exception stops it from being sent.'
    },
    {
      label: 'Node.js',
      icon: NodejsIcon,
      code: `await syncBilling();
«await fetch(process.env.HEARTBEAT_URL, { method: 'POST' });»`,
      note: 'Keep the request last, so an error stops it from being sent.'
    }
  ];

  const jobs = [
    {
      name: 'Database backups',
      every: 'Every 6 hours',
      why: 'Find out a backup stopped running before the day you need it.',
      missed: [26]
    },
    {
      name: 'Billing and payouts',
      every: 'Every night',
      why: 'Know that customers were charged and sellers were paid.',
      missed: []
    },
    {
      name: 'Queue workers',
      every: 'Every minute',
      why: 'Catch a worker that’s still running but has stopped picking up jobs.',
      missed: [27, 28, 29]
    },
    {
      name: 'Certificate renewals',
      every: 'Every 30 days',
      why: 'Notice a failed renewal while there’s still time to fix it.',
      missed: []
    }
  ];
</script>

<ProductHead
  slug="heartbeat-monitoring"
  title="Cron job and heartbeat monitoring"
  description="Get notified when a cron job, backup, or queue worker misses a check-in. Add one HTTP request to the end of the job and choose how often to expect it."
/>

<main>
  <ProductHero
    title="Know when a job doesn’t run."
    intro="Heartbeat monitoring for cron jobs, backups, and queue workers. Your job checks in when it finishes, and Orvo lets you know if it doesn’t."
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
        You choose how often to expect a check-in and how much extra time to allow. Here’s what
        happens when a nightly billing sync doesn’t report in.
      </SectionIntro>
      <div class="mt-9"><MissedCheckIn /></div>
    </div>
  </section>

  <section aria-labelledby="line-heading" class="py-14 md:py-20">
    <div
      class="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-x-14 gap-y-8 px-3 md:px-6 lg:grid-cols-[0.7fr_1.3fr]"
    >
      <div>
        <SectionIntro id="line-heading" title="Add one request to the end of the job.">
          Each monitor has its own URL. Send it a GET or POST request when the job finishes. You
          don’t need to install an agent or add any headers.
        </SectionIntro>
        <TextLink href="/docs/guides/monitor-a-cron-job" class="mt-5">Read the setup guide</TextLink
        >
      </div>
      <CodeTabs {snippets} label="Where the job runs" />
    </div>
  </section>

  <section aria-labelledby="jobs-heading" class="py-14 md:py-20">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <SectionIntro id="jobs-heading" title="Keep track of the work nobody is watching.">
        A job that fails usually leaves an error behind. A job that never started leaves nothing, so
        it’s easy to miss.
      </SectionIntro>
      <Card class="border-foreground/20 mt-9 gap-0 overflow-hidden border p-0 shadow-none ring-0">
        <ul class="divide-y">
          {#each jobs as job (job.name)}
            <li class="grid items-center gap-x-10 gap-y-3.5 p-5 lg:grid-cols-[minmax(0,1fr)_28rem]">
              <div>
                <h3 class="flex flex-wrap items-baseline gap-x-2.5 text-lg font-medium">
                  {job.name}
                  <span class="text-muted-foreground text-base font-normal tracking-normal"
                    >{job.every}</span
                  >
                </h3>
                <p class="text-muted-foreground mt-0.5 text-base leading-relaxed">{job.why}</p>
              </div>
              <div
                class="flex gap-[3px] sm:gap-1"
                role="img"
                aria-label={job.missed.length
                  ? `${job.missed.length} of the last 30 check-ins missed`
                  : 'All of the last 30 check-ins received'}
              >
                {#each { length: 30 }, i (i)}
                  <span
                    class={[
                      'h-7 min-w-0 flex-1 rounded-[3px] bg-linear-to-t',
                      (job.missed as number[]).includes(i)
                        ? 'from-destructive to-destructive/70'
                        : job.missed.length
                          ? 'from-emerald-500/90 to-emerald-500/65'
                          : 'from-emerald-500/45 to-emerald-500/30'
                    ]}
                  ></span>
                {/each}
              </div>
            </li>
          {/each}
        </ul>
      </Card>
    </div>
  </section>

  <ProductClose
    slug="heartbeat-monitoring"
    heading="Questions about heartbeats"
    placement="heartbeats_cta"
    next={['alerting', 'log-management', 'scout-ai']}
    questions={[
      {
        question: 'How is a heartbeat different from an uptime check?',
        answer:
          'An uptime check calls your service from the outside to see if it responds. A heartbeat works the other way around: your job calls Orvo, which suits work that has no public address.'
      },
      {
        question: 'How often can a job check in?',
        answer:
          'Anywhere from every second to every 30 days, with a grace period of up to 30 days. Orvo looks for overdue jobs once a minute.'
      },
      {
        question: 'Can I use a cron expression?',
        answer:
          'Not yet. You set an interval, such as every hour or every day, and Orvo counts from the last check-in.'
      },
      {
        question: 'Will a new monitor alert me before I’ve set it up?',
        answer:
          'No. Orvo starts watching after the first check-in, so you can create the monitor first and add the request to your job later.'
      },
      {
        question: 'Can I find out why a job failed?',
        answer:
          'A heartbeat tells you that a job didn’t finish. Send the job’s logs or traces to Orvo as well and you can see what it was doing when it stopped.'
      },
      {
        question: 'Can I pause a monitor during maintenance?',
        answer:
          'Yes. Pausing also resolves any open incident, without sending a recovery notification. Check in around the time you resume, so the job doesn’t look overdue.'
      }
    ]}
  />
</main>
