<script>
  import * as Carousel from '@repo/components/ui/carousel';
  import AlertsCard from './alerts-card.svelte';
  import DeploymentsCard from './deployments-card.svelte';
  import HeartbeatsCard from './heartbeats-card.svelte';
  import HostMonitoringCard from './host-monitoring-card.svelte';
  import IncidentsCard from './incidents-card.svelte';

  /**
   * Lands each card under the section heading, clear of the faded edge. Slides carry their gap on the
   * left, so this is the heading inset less one gap. Keep in step with the CSS variables below.
   */
  const alignToHeading = (/** @type {number} */ viewSize) =>
    viewSize >= 768 ? Math.max(0, viewSize / 2 - 576) : Math.max(0, viewSize * 0.07 - 23);
</script>

<section id="monitoring" class="py-14 md:py-20">
  <Carousel.Root aria-labelledby="monitoring-heading" opts={{ align: alignToHeading }}>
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
          class="ms-[var(--heading-inset)] flex basis-[var(--card-width)] flex-col py-2 ps-0"
        >
          <HostMonitoringCard />
        </Carousel.Item>
        <Carousel.Item
          aria-label="Heartbeats"
          class="flex basis-[calc(var(--card-width)_+_var(--card-gap))] flex-col py-2 ps-[var(--card-gap)]"
        >
          <HeartbeatsCard />
        </Carousel.Item>
        <Carousel.Item
          aria-label="Deployments"
          class="flex basis-[calc(var(--card-width)_+_var(--card-gap))] flex-col py-2 ps-[var(--card-gap)]"
        >
          <DeploymentsCard />
        </Carousel.Item>
        <Carousel.Item
          aria-label="Alerts and notifications"
          class="flex basis-[calc(var(--card-width)*0.8_+_var(--card-gap))] flex-col py-2 ps-[var(--card-gap)]"
        >
          <AlertsCard />
        </Carousel.Item>
        <Carousel.Item
          aria-label="Incidents"
          class="me-[max(var(--heading-inset),var(--edge-padding))] flex basis-[calc(var(--card-width)_+_var(--card-gap))] flex-col py-2 ps-[var(--card-gap)]"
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
    /* Never fade past the content edge, or the cards lose their border. */
    --edge-fade: min(var(--heading-inset), var(--fade-width));
    --edge-padding: calc(var(--fade-width) + 1px);
    --card-gap: 1.5rem;
    --card-width: calc(100% - 2 * var(--edge-padding));
    mask-image: linear-gradient(
      to right,
      transparent,
      black var(--edge-fade),
      black calc(100% - var(--edge-fade)),
      transparent
    );
  }
  @media (width >= 48rem) {
    .monitoring-cards {
      --heading-padding: 1.5rem;
      /* Two cards and a gap fill the content width, like the grid above. */
      --card-width: min(calc(50% - 2.25rem), 33.75rem);
    }
  }
</style>
