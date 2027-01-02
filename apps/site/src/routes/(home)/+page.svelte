<script lang="ts">
  import { PRO_PLAN } from '$lib/pricing';
  import SocialImage from '$lib/social-image.svelte';
  import OpentelemetrySection from './_components/opentelemetry-section.svelte';
  import CtaSection from './_components/cta-section.svelte';
  import FeaturesSection from './_components/features-section/features-section.svelte';
  import DashboardsSection from './_components/dashboards-section.svelte';
  import HeroSection from './_components/hero-section.svelte';
  // import WhyOrvoSection from './_components/why-orvo-section.svelte';
  import ScoutSection from './_components/scout-section/scout-section.svelte';
  import MonitoringSection from './_components/monitoring-section/monitoring-section.svelte';
  import PlansSection from './_components/plans-section.svelte';
  import FaqSection from './_components/faq-section.svelte';

  const siteJsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': 'https://orvo.sh/#organization',
        name: 'Orvo',
        legalName: 'Sopeasy, LLC',
        url: 'https://orvo.sh/',
        logo: 'https://orvo.sh/favicon.png',
        email: 'team@orvo.sh',
        sameAs: ['https://github.com/orvo-sh/orvo']
      },
      {
        '@type': 'SoftwareApplication',
        '@id': 'https://orvo.sh/#software',
        name: 'Orvo',
        url: 'https://orvo.sh/',
        description:
          'Open source observability built on OpenTelemetry, with logs, metrics, traces, infrastructure monitoring, and investigations with Scout AI.',
        applicationCategory: 'DeveloperApplication',
        operatingSystem: 'Web',
        publisher: { '@id': 'https://orvo.sh/#organization' },
        offers: {
          '@type': 'Offer',
          url: 'https://orvo.sh/pricing',
          price: PRO_PLAN.priceUsd,
          priceCurrency: 'USD',
          priceSpecification: {
            '@type': 'UnitPriceSpecification',
            price: PRO_PLAN.priceUsd,
            priceCurrency: 'USD',
            unitCode: 'MON'
          }
        }
      }
    ]
  }).replace(/</g, '\\u003c');
</script>

<svelte:head>
  <title>Orvo — Observability built on OpenTelemetry</title>
  <meta
    name="description"
    content="Application telemetry, infrastructure monitoring, and investigations with Scout AI. Orvo is built on OpenTelemetry to help you understand production."
  />
  <link rel="canonical" href="https://orvo.sh/" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="Orvo — Observability built on OpenTelemetry" />
  <meta
    property="og:description"
    content="Application telemetry, infrastructure monitoring, and investigations with Scout AI. Orvo is built on OpenTelemetry to help you understand production."
  />
  <meta property="og:url" content="https://orvo.sh/" />
  <meta property="og:site_name" content="Orvo" />
  <meta name="twitter:title" content="Orvo — Observability built on OpenTelemetry" />
  <meta
    name="twitter:description"
    content="Application telemetry, infrastructure monitoring, and investigations with Scout AI. Orvo is built on OpenTelemetry to help you understand production."
  />
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- Escaped structured data built from repository-owned values. -->
  {@html `<script type="application/ld+json">${siteJsonLd}</script>`}
</svelte:head>

<SocialImage />
<HeroSection />
<!-- <WhyOrvoSection /> -->
<FeaturesSection />
<OpentelemetrySection />
<MonitoringSection />
<DashboardsSection />
<ScoutSection />
<PlansSection />
<FaqSection />
<CtaSection />
