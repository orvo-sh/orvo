<script>
  import AlertsCard from './alerts-card.svelte';
  import HeartbeatsCard from './heartbeats-card.svelte';
  import HostMonitoringCard from './host-monitoring-card.svelte';
  import IncidentsCard from './incidents-card.svelte';
</script>

<section id="monitoring" class="py-14 md:py-20">
  <div class="mx-auto flex w-full max-w-6xl flex-col gap-10 px-3 md:px-6">
    <div class="space-y-3">
      <h2 class="max-w-xl text-3xl font-medium tracking-tight text-balance lg:text-4xl">
        Know when production needs you.
      </h2>
      <p class="text-secondary-foreground max-w-150 text-lg leading-relaxed">
        You shouldn't have to watch a dashboard all day to know something is wrong. Monitor host
        health and scheduled jobs, get notified when they need attention, and track incidents
        through resolution.
      </p>
    </div>

    <div class="grid grid-cols-1 gap-6 md:grid-cols-12">
      <HostMonitoringCard />
      <HeartbeatsCard />
      <div class="grid items-start gap-6 md:col-span-12 md:grid-cols-2">
        <IncidentsCard />
        <AlertsCard />
      </div>
    </div>
  </div>
</section>
