<script lang="ts">
  import type { Pt } from '$lib/crayon/geometry';
  import { GitHubIcon } from '@repo/components/icons/github';
  import { IconTerminal2 } from '@tabler/icons-svelte';
  import CodeTabs from '../_components/code-tabs.svelte';
  import FeatureCard from '../_components/feature-card.svelte';
  import ProductClose from '../_components/product-close.svelte';
  import ProductHead from '../_components/product-head.svelte';
  import ProductHero from '../_components/product-hero.svelte';
  import SectionIntro from '../_components/section-intro.svelte';
  import SlackMessage from '../_components/slack-message.svelte';
  import SlackWindow from '../_components/slack-window.svelte';
  import TextLink from '../_components/text-link.svelte';
  import ReleaseCompare from './_components/release-compare.svelte';
  import ReleaseMarker from './_components/release-marker.svelte';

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
      icon: GitHubIcon,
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
      icon: IconTerminal2,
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
  description="Compare error rate, latency, and traffic before and after each release. Record deployments from GitHub Actions or any CI/CD pipeline."
/>

<main>
  <ProductHero
    title="See what each release did to production."
    intro="Deployment tracking that compares error rate, latency, and traffic before and after you ship, so you can decide whether to roll back."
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
      <SectionIntro id="releases-heading" title="Compare performance before and after you ship.">
        Every deployment gets the same comparison, whether it broke something, fixed something, or
        changed nothing at all.
      </SectionIntro>
      <div class="mt-9"><ReleaseCompare /></div>
    </div>
  </section>

  <section aria-labelledby="context-heading" class="py-14 md:py-20">
    <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
      <SectionIntro id="context-heading" title="Your releases, next to everything else.">
        When something changes in production, the first question is usually what shipped. Orvo shows
        you wherever you’re already looking.
      </SectionIntro>
      <div class="mt-9 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <FeatureCard
          class="lg:col-span-6"
          title="On your charts"
          link={{ href: '/product/metrics-monitoring', label: 'Explore metrics' }}
        >
          {#snippet visual()}<ReleaseMarker />{/snippet}
          Deployments appear as markers on Home, your metrics, and your dashboards. Hover over one to
          see who shipped it and what changed.
        </FeatureCard>
        <FeatureCard
          class="lg:col-span-6"
          title="In your alerts"
          link={{ href: '/product/alerting', label: 'Explore alerts' }}
        >
          {#snippet visual()}
            <SlackWindow
              channel="ops-alerts"
              label="Example Orvo alert in Slack, naming the release that went out just before it"
              class="h-full"
            >
              <SlackMessage
                status="Incident opened"
                title="High checkout error rate"
                time="14:26"
                fields={[
                  ['Observed', '2.24'],
                  ['Threshold', 'gt 2 over 5m'],
                  ['Recent deployment', 'payments-service v2.14.3 (production) by Alex Rivera']
                ]}
              />
            </SlackWindow>
          {/snippet}
          If a release went out in the two hours before an alert, it’s included in the notification and
          the incident.
        </FeatureCard>
      </div>
    </div>
  </section>

  <section aria-labelledby="ci-heading" class="py-14 md:py-20">
    <div
      class="mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-x-14 gap-y-8 px-3 md:px-6 lg:grid-cols-[0.7fr_1.3fr]"
    >
      <div>
        <SectionIntro id="ci-heading" title="Add one step to your pipeline.">
          Use our GitHub Action, or send an HTTP request from any CI/CD tool. Match the service name
          in your traces and Orvo does the rest.
        </SectionIntro>
        <TextLink href="/docs/guides/track-a-deployment" class="mt-5">Read the setup guide</TextLink
        >
      </div>
      <CodeTabs {snippets} label="Your CI" />
    </div>
  </section>

  <ProductClose
    slug="deployment-tracking"
    heading="Questions about deployments"
    placement="deployments_cta"
    next={['metrics-monitoring', 'alerting', 'distributed-tracing']}
    questions={[
      {
        question: 'Does Orvo deploy my code?',
        answer:
          'No. Your pipeline keeps deploying as it does today and tells Orvo when a release goes out. Rollbacks also happen in your pipeline.'
      },
      {
        question: 'Which CI/CD tools does it work with?',
        answer:
          'Any that can send an HTTP request, including GitLab CI, CircleCI, Jenkins, and Buildkite. GitHub Actions has a ready-made action that also fills in the commit and author.'
      },
      {
        question: 'How soon can I compare a release?',
        answer:
          'Straight away. Orvo compares the same amount of time on both sides and lets you know while it’s still collecting. You can look at anything from 15 minutes to 24 hours.'
      },
      {
        question: 'Where do the before and after numbers come from?',
        answer:
          'From the traces your service sends. The service name on the deployment needs to match service.name in your telemetry.'
      },
      {
        question: 'Can I record failed deployments and rollbacks?',
        answer:
          'Yes. A deployment can be in progress, successful, failed, or rolled back, and your pipeline can update it as things change.'
      }
    ]}
  />
</main>
