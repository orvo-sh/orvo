<script>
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
