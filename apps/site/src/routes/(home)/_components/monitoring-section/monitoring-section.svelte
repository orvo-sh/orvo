<script>
  import * as Carousel from '@repo/components/ui/carousel';
  import AlertsCard from './alerts-card.svelte';
  import DeploymentsCard from './deployments-card.svelte';
  import HeartbeatsCard from './heartbeats-card.svelte';
  import HostMonitoringCard from './host-monitoring-card.svelte';
  import IncidentsCard from './incidents-card.svelte';
</script>

<section id="monitoring" class="py-14 md:py-20">
  <Carousel.Root aria-labelledby="monitoring-heading" opts={{ align: 'start' }}>
    <div class="mx-auto mb-6 flex max-w-6xl flex-wrap items-end justify-between gap-4 px-3 md:px-6">
      <div class="space-y-3">
        <h2
          id="monitoring-heading"
          class="max-w-xl text-3xl font-medium tracking-tight text-balance lg:text-4xl"
        >
          Know when production needs you.
        </h2>
        <p class="text-secondary-foreground max-w-150 text-lg leading-relaxed">
          You shouldn't have to watch a dashboard all day to know something is wrong. Monitor host
          health, scheduled jobs, and deployments, get notified when they need attention, and track
          incidents through resolution.
        </p>
      </div>

      <div class="ml-auto flex shrink-0 gap-2">
        <Carousel.Previous size="icon" class="static translate-y-0" />
        <Carousel.Next size="icon" class="static translate-y-0" />
      </div>
    </div>

    <div class="monitoring-cards mx-auto max-w-[96rem]">
      <Carousel.Content class="ms-0">
        <Carousel.Item
          aria-label="Host monitoring"
          class="ms-[var(--heading-inset)] flex basis-[var(--monitoring-slide-width)] flex-col py-1 ps-0 pe-4"
        >
          <HostMonitoringCard />
        </Carousel.Item>
        <Carousel.Item
          aria-label="Heartbeats"
          class="flex basis-[var(--monitoring-slide-width)] flex-col py-1"
        >
          <HeartbeatsCard />
        </Carousel.Item>
        <Carousel.Item
          aria-label="Deployments"
          class="flex basis-[var(--monitoring-slide-width)] flex-col py-1"
        >
          <DeploymentsCard />
        </Carousel.Item>
        <Carousel.Item
          aria-label="Alerts and notifications"
          class="flex basis-[calc((var(--monitoring-slide-width)_-_1rem)*0.8_+_1rem)] flex-col py-1"
        >
          <AlertsCard />
        </Carousel.Item>
        <Carousel.Item
          aria-label="Incidents"
          class="me-[var(--edge-padding)] flex basis-[var(--monitoring-slide-width)] flex-col py-1"
        >
          <IncidentsCard />
        </Carousel.Item>
      </Carousel.Content>
    </div>
  </Carousel.Root>
</section>

<style>
  .monitoring-cards {
    --heading-padding: 0.75rem;
    --heading-inset: calc(max(0px, 50% - 36rem) + var(--heading-padding));
    --fade-width: clamp(1.25rem, 7vw, 7rem);
    --edge-padding: calc(var(--fade-width) + 1px);
    --monitoring-slide-width: calc(100% - 2 * var(--edge-padding) + 1rem);
    mask-image: linear-gradient(
      to right,
      transparent,
      black min(var(--heading-inset), var(--fade-width)),
      black calc(100% - var(--fade-width)),
      transparent
    );
  }
  @media (width >= 48rem) {
    .monitoring-cards {
      --heading-padding: 1.5rem;
      --monitoring-slide-width: min(calc(50% - 1rem), 35rem);
    }
  }
</style>
