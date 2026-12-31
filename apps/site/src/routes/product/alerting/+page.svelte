<script lang="ts">
  import AlertRule from '$lib/assets/product/alert-rule.webp';
  import type { Pt } from '$lib/crayon/geometry';
  import Scribble from '$lib/crayon/scribble.svelte';
  import { SlackIcon } from '@repo/components/icons/slack';
  import { IconMail, IconWebhook } from '@tabler/icons-svelte';
  import ProductClose from '../_components/product-close.svelte';
  import ProductHead from '../_components/product-head.svelte';
  import ProductHero from '../_components/product-hero.svelte';
  import SectionIntro from '../_components/section-intro.svelte';
  import SlackAlert from '../_components/slack-alert.svelte';
  import TextLink from '../_components/text-link.svelte';
  import WashBand from '../_components/wash-band.svelte';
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

  const ways = [
    {
      icon: SlackIcon,
      name: 'Slack',
      text: 'Resolve it or ask Scout about it without leaving the channel.',
      href: '/docs/integrations/slack'
    },
    {
      icon: IconMail,
      name: 'Email',
      text: 'Up to five people on each destination.',
      href: '/docs/integrations/email'
    },
    {
      icon: IconWebhook,
      name: 'Webhooks',
      text: 'Send JSON to PagerDuty, Opsgenie, or anything of your own.',
      href: '/docs/integrations/webhooks'
    }
  ];
</script>

<ProductHead
  slug="alerting"
  title="Alerting on any OpenTelemetry metric"
  description="Set a threshold on errors, latency, or any metric you send. Orvo opens an incident, attaches the recent deployment, and tells you in Slack, email, or a webhook."
/>

<main>
  <ProductHero
    title="Hear about it before your customers do."
    intro="Set a threshold on errors, latency, or any metric you send. When it’s crossed, Orvo opens an incident and tells the right people what just shipped."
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
      <SectionIntro id="tune-heading" title="Where would you draw the line?">
        This hour has one harmless blip and one bad release. Move the threshold until you’d hear
        about the release and sleep through the blip.
      </SectionIntro>
      <div class="mt-9"><ThresholdTuner /></div>
    </div>
  </section>

  <section aria-labelledby="rule-heading" class="relative overflow-hidden py-14 md:py-20">
    <div
      class="mx-auto grid w-full max-w-6xl items-center gap-x-14 gap-y-10 px-3 md:px-6 lg:grid-cols-[0.78fr_1.22fr]"
    >
      <div class="relative z-10">
        <SectionIntro id="rule-heading" title="Two rules are already on.">
          Every new app starts with one for a high error rate and one for slow requests. Change
          them, or write your own for a single service, environment, or attribute.
        </SectionIntro>
        <p class="text-secondary-foreground mt-4 text-lg leading-relaxed">
          Not sure what to pick? Describe it to Scout and it fills in the rule for you to check.
        </p>
        <TextLink href="/docs/guides/create-useful-alerts" class="mt-5"
          >Read how to write useful alerts</TextLink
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

  <WashBand labelledby="message-heading">
    <div class="grid items-center gap-x-16 gap-y-10 lg:grid-cols-2">
      <div>
        <SectionIntro id="message-heading" title="A message you can act on.">
          What crossed the line, by how much, and what was deployed in the two hours before. That
          last part is often the answer.
        </SectionIntro>
        <ul class="border-foreground/20 mt-8 border-t">
          {#each ways as way (way.name)}
            <li class="border-foreground/20 border-b">
              <!-- eslint-disable svelte/no-navigation-without-resolve -->
              <a
                href={way.href}
                class="focus-visible:ring-ring/40 grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-3.5 rounded-md py-4 outline-none hover:underline hover:underline-offset-4 focus-visible:ring-3"
              >
                <way.icon class="mt-1 size-5" alt="" aria-hidden="true" />
                <span class="text-lg leading-relaxed">
                  <span class="font-medium">{way.name}.</span>
                  {way.text}
                </span>
              </a>
              <!-- eslint-enable svelte/no-navigation-without-resolve -->
            </li>
          {/each}
        </ul>
      </div>
      <div class="space-y-4">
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
        <SlackAlert
          resolved
          status="Resolved"
          title="High checkout error rate"
          time="14:47"
          fields={[
            ['Metric', '$request.error_rate'],
            ['Observed', '0.61']
          ]}
        />
      </div>
    </div>
  </WashBand>

  <ProductClose
    slug="alerting"
    heading="Questions about alerts"
    placement="alerting_cta"
    next={['heartbeat-monitoring', 'scout-ai', 'metrics-monitoring']}
    questions={[
      {
        question: 'How quickly will I know?',
        answer:
          'Orvo checks every rule once a minute. A shorter window reacts sooner and a longer one ignores more noise. You can set anything from 1 minute to 24 hours.'
      },
      {
        question: 'Will it keep messaging me about the same problem?',
        answer:
          'Each rule opens one incident at a time. While it stays open you can be reminded every so often, or turn reminders off. When the numbers recover, Orvo closes it and lets you know.'
      },
      {
        question: 'What if data stops arriving?',
        answer:
          'The rule shows as having no data. Orvo won’t open an incident because of the gap, and won’t close an open one either. To catch a job that goes quiet, use a heartbeat.'
      },
      {
        question: 'What happens if a notification fails to send?',
        answer:
          'Orvo tries again after 1, 5, and 15 minutes, and the incident shows whether each one was delivered.'
      }
    ]}
  />
</main>
