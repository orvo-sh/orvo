<script lang="ts">
  import type { Pt } from '$lib/crayon/geometry';
  import Scribble from '$lib/crayon/scribble.svelte';
  import CodeTabs from '../_components/code-tabs.svelte';
  import ProductClose from '../_components/product-close.svelte';
  import ProductHead from '../_components/product-head.svelte';
  import ProductHero from '../_components/product-hero.svelte';
  import SectionIntro from '../_components/section-intro.svelte';
  import SlackAlert from '../_components/slack-alert.svelte';
  import TextLink from '../_components/text-link.svelte';
  import WashBand from '../_components/wash-band.svelte';
  import ReleaseCompare from './_components/release-compare.svelte';

  // Up when it ships, down when it's rolled back.
  const wide: Pt[] = [
    [-1300, 600],
    [-300, 590],
    [140, 604],
    [480, 570],
    [660, 500],
    [756, 470],
    [826, 408],
    [860, 290],
    [906, 192],
    [1000, 160],
    [1100, 164],
    [1180, 178],
    [1230, 262],
    [1262, 372],
    [1330, 432],
    [1460, 440],
    [2700, 430]
  ];
  const narrow: Pt[] = [
    [-800, 614],
    [-100, 608],
    [50, 600],
    [120, 572],
    [160, 524],
    [206, 490],
    [262, 486],
    [308, 510],
    [340, 556],
    [400, 576],
    [1300, 580]
  ];

  const snippets = [
    {
      label: 'GitHub Actions',
      code: `- name: Record deployment in Orvo
  if: always()
  uses: orvo-sh/deploy-action@v1
  with:
    ingestion-key: \${{ secrets.ORVO_INGESTION_KEY }}
    service: checkout-api
    environment: production
    version: \${{ github.ref_name }}-\${{ github.sha }}
    status: \${{ job.status == 'success' && 'success' || 'failed' }}`,
      note: 'The commit, message, author, and repository are filled in for you.'
    },
    {
      label: 'Any other CI',
      code: `curl -fsS -X POST "https://ingest.orvo.sh/v1/deployments" \\
  -H "Authorization: Bearer $ORVO_INGESTION_KEY" \\
  -H "Content-Type: application/json" \\
  -H "Idempotency-Key: deploy-checkout-api-$BUILD_ID" \\
  -d '{
    "service": "checkout-api",
    "environment": "production",
    "version": "v2.14.3",
    "status": "success"
  }'`,
      note: 'Send the same key again to update a release, for example from in_progress to success.'
    }
  ];
</script>

<ProductHead
  slug="deployment-tracking"
  title="Deployment tracking for every release"
  description="See what each release did to error rate, latency, and traffic. Record deployments from GitHub Actions or any CI, and see them on your charts and alerts."
/>

<main>
  <ProductHero
    title="See what each release did to production."
    intro="Deployment tracking that compares error rate, latency, and traffic before and after you ship, so you know whether to move on or roll back."
    placement="deployments"
    docs="/docs/product/deployments"
    seed={13}
    wide={{ knots: wide }}
    narrow={{ knots: narrow, w: 14 }}
    image={{
      src: '/docs/screenshots/product/deployment-detail.webp',
      alt: 'Release v2.14.3 in Orvo, with error rate up from 0.42% to 2.38% and p95 latency up from 192 to 418 milliseconds',
      width: 2880,
      height: 1800,
      phone: [235, -40]
    }}
  />

  <section aria-labelledby="releases-heading" class="py-14 md:py-20">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <SectionIntro id="releases-heading" title="Bad, boring, or better?">
        Three releases from the same shop. Pick one and look either side of the line.
      </SectionIntro>
      <div class="mt-9"><ReleaseCompare /></div>
    </div>
  </section>

  <section aria-labelledby="pin-heading" class="relative overflow-hidden py-14 md:py-20">
    <div
      class="mx-auto grid w-full max-w-6xl items-center gap-x-14 gap-y-10 px-3 md:px-6 lg:grid-cols-[1.15fr_0.85fr]"
    >
      <div class="relative max-lg:order-last">
        <Scribble
          size={[760, 520]}
          color="color-mix(in oklab, var(--color-crayon-2) 72%, white)"
          w={46}
          seed={6}
          class="absolute -bottom-[34%] -left-[14%] w-[92%]"
        />
        <img
          src="/docs/screenshots/product/deployment-marker-hover.webp"
          alt="An Orvo error rate chart with the v2.14.3 pin open at the exact point the line jumps, showing its commit message and author"
          width="1172"
          height="552"
          loading="lazy"
          class="border-foreground/20 bg-card relative h-auto w-full rounded-xl border shadow-[0_18px_50px_-22px_rgba(16,23,34,0.3)]"
        />
      </div>
      <div class="relative z-10">
        <SectionIntro id="pin-heading" title="The line jumps. The reason is right there.">
          Releases appear as pins on your overview, metrics, and dashboards. Point at one to see who
          shipped it and the commit message.
        </SectionIntro>
        <TextLink href="/product/metrics-monitoring" class="mt-5">See metrics monitoring</TextLink>
      </div>
    </div>
  </section>

  <section aria-labelledby="ci-heading" class="py-14 md:py-20">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <div class="grid items-end gap-x-16 gap-y-5 lg:grid-cols-2">
        <SectionIntro id="ci-heading" title="One step in the pipeline you already have." />
        <p class="text-secondary-foreground max-w-150 text-lg leading-relaxed">
          Add it after your deploy step. Use the same service name as your traces and the
          before-and-after charts fill themselves in.
        </p>
      </div>
      <CodeTabs {snippets} label="Your CI" class="mt-9" />
      <TextLink href="/docs/guides/track-a-deployment" class="mt-6">Follow the setup guide</TextLink
      >
    </div>
  </section>

  <WashBand labelledby="alert-heading" seed={5}>
    <div class="grid items-center gap-x-16 gap-y-10 lg:grid-cols-2">
      <div>
        <SectionIntro id="alert-heading" title="When something breaks, you see what shipped.">
          If an alert fires within two hours of a release, the release is in the message. No
          scrolling back through the deploys channel to work out who changed what.
        </SectionIntro>
        <TextLink href="/product/alerting" class="bg-background/70 hover:bg-background mt-5"
          >See alerting</TextLink
        >
      </div>
      <SlackAlert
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
    </div>
  </WashBand>

  <ProductClose
    slug="deployment-tracking"
    heading="Questions about deployments"
    placement="deployments_cta"
    next={['metrics-monitoring', 'alerting', 'distributed-tracing']}
    questions={[
      {
        question: 'Does Orvo deploy my code?',
        answer:
          'No. Your pipeline deploys as it does now, then tells Orvo what went out. Rolling back is also done from your pipeline.'
      },
      {
        question: 'How soon after a release can I compare?',
        answer:
          'Straight away. While a release is new, Orvo compares equal time on both sides and tells you it’s still collecting. You can look at 15 minutes, 30 minutes, 1 hour, 6 hours, or 24 hours.'
      },
      {
        question: 'Why is the comparison empty?',
        answer:
          'It’s worked out from your incoming request traces. Check that the service name you send with the release matches service.name in your telemetry.'
      },
      {
        question: 'Can I record failed deploys and rollbacks?',
        answer:
          'Yes. A release can be in progress, successful, failed, or rolled back, and you can update it as your pipeline moves along.'
      }
    ]}
  />
</main>
