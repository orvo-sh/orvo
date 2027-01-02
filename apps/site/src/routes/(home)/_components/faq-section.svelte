<script lang="ts">
  import { DEMO_URL } from '$lib/demo';
  import { PRO_PLAN } from '$lib/pricing';
  import * as Accordion from '@repo/components/ui/accordion';

  const faqItems = [
    {
      value: 'getting-started',
      question: 'How do I get started with Orvo?',
      answer: `Start a ${PRO_PLAN.trialDays}-day free trial, create an app, and send telemetry from one service using your OTLP endpoint and ingestion key. The setup guides walk you through the first test request.`
    },
    {
      value: 'demo',
      question: 'Can I try Orvo without signing up?',
      answer:
        'Yes. The demo is the real Orvo interface on sample data. Follow an incident from the alert to its cause, or look around on your own. You can open it',
      link: { label: 'at demo.orvo.sh', href: DEMO_URL }
    },
    {
      value: 'existing-instrumentation',
      question: 'Do I need to change my existing instrumentation?',
      answer:
        'No. Keep your existing OpenTelemetry instrumentation and add Orvo as an OTLP destination. You can point an exporter to Orvo or route data through your existing OpenTelemetry Collector.'
    },
    {
      value: 'existing-tools',
      question: 'Can I use Orvo alongside my existing observability tools?',
      answer:
        'Yes. Configure your OpenTelemetry Collector to export the same telemetry to Orvo and your existing backend, so you can adopt Orvo without removing the tools you already use.'
    },
    {
      value: 'pricing',
      question: "How does Orvo's pricing work?",
      answer: `Orvo Pro is $${PRO_PLAN.priceUsd} per month. It includes ${PRO_PLAN.includedIngestGb} GB of monthly telemetry ingest, ${PRO_PLAN.includedScoutCredits.toLocaleString('en-US')} Scout credits, and ${PRO_PLAN.retentionDays}-day retention. Ingest and Scout overages are billed separately when enabled.`
    },
    {
      value: 'team-and-hosts',
      question: 'Do I pay more for additional team members or hosts?',
      answer:
        'No. Pro includes unlimited team members, hosts, and queries. Your base plan does not increase as you add people or hosts.'
    },
    {
      value: 'usage-allowance',
      question: 'What happens if I exceed my monthly usage allowance?',
      answer: `You can enable ingest overages at $${PRO_PLAN.ingestOveragePerGb.toFixed(2)} per additional GB and Scout overages at $${PRO_PLAN.scoutOveragePerThousandCredits} per 1,000 additional credits. If overages are disabled, further ingest or Scout use stops at its allowance. Set separate monthly budgets for each; usage already incurred remains billable if you later turn overages off.`
    },
    {
      value: 'scout-ai',
      question: 'How does Scout AI work?',
      answer:
        'Ask Scout a question in plain language. It searches your app’s logs, traces, metrics, incidents, and operational data, then returns an answer you can check against the evidence. Scout asks you to confirm consequential changes.'
    },
    {
      value: 'scout-open-source',
      question: 'Is Orvo open source?',
      answer:
        'Yes. The Orvo codebase is open source under the GNU Affero General Public License v3.0 (AGPL-3.0). You can view the source code',
      link: { label: 'on GitHub', href: 'https://github.com/orvo-sh/orvo' }
    },
    {
      value: 'self-hosting',
      question: 'Can I self-host Orvo?',
      answer:
        'Yes. Download one Docker Compose file, start it, and create your account. There is no subscription or ingest quota, and your telemetry stays on your server. You look after the server, backups, and upgrades. Setup is covered in',
      link: { label: 'the self-hosting guide', href: '/docs/getting-started/self-hosting' }
    },
    {
      value: 'ai-training',
      question: 'Is my telemetry used to train AI models?',
      answer:
        'No. Orvo does not train AI models on customer data and does not permit its AI providers to train on it. When you use Scout, your prompt and relevant telemetry may be sent to OpenAI to generate a response; that processing is separate from model training.'
    },
    {
      value: 'data-location',
      question: 'Where is my data stored?',
      answer:
        'Orvo’s primary application and database infrastructure, including database backups, runs on AWS in Frankfurt, Germany (EU).'
    }
  ];

  const faqJsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqItems.map(({ question, answer, link }) => ({
      '@type': 'Question',
      name: question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: link ? `${answer} ${link.label}.` : answer
      }
    }))
  }).replace(/</g, '\\u003c');
</script>

<svelte:head>
  {@html `<script type="application/ld+json">${faqJsonLd}</script>`}
</svelte:head>

<section aria-labelledby="faq-heading" class="py-14 md:py-20">
  <div class="mx-auto w-full max-w-6xl px-3 md:px-6">
    <h2 id="faq-heading" class="mb-5 text-3xl font-medium tracking-tight lg:text-4xl">
      Facts and questions
    </h2>

    <Accordion.Root type="single" class="w-full">
      {#each faqItems as item (item.value)}
        <Accordion.Item value={item.value}>
          <Accordion.Trigger class="items-center gap-3 py-4 text-base md:text-lg">
            {item.question}
          </Accordion.Trigger>
          <Accordion.Content
            class="text-muted-foreground max-w-[70ch] pb-4 text-base leading-relaxed"
          >
            {item.answer}{#if item.link}{' '}
              <a class="text-foreground underline underline-offset-4" href={item.link.href}
                >{item.link.label}</a
              >.{/if}
          </Accordion.Content>
        </Accordion.Item>
      {/each}
    </Accordion.Root>
  </div>
</section>
