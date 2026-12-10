<script>
  import LogsCard from './logs-card.svelte';
  import MetricsCard from './metrics-card.svelte';
  import TracesCard from './traces-card.svelte';
</script>

<section
  id="features"
  class="border-foreground/10 from-background via-muted/20 to-background bg-linear-to-b py-14 md:py-20"
>
  <div class="mx-auto flex w-full max-w-6xl flex-col gap-10 px-3 md:px-6">
    <div class="space-y-3">
      <h2 class="max-w-2xl text-3xl font-medium tracking-tight text-balance lg:text-4xl">
        Your telemetry belongs together.
      </h2>

      <p class="text-secondary-foreground max-w-150 text-lg leading-relaxed">
        Explore application behaviour through logs, metrics, and traces. Investigate errors, compare
        performance over time, and follow requests across services.
      </p>
    </div>

    <div class="grid grid-cols-1 gap-6 md:grid-cols-12">
      <LogsCard />

      <MetricsCard />

      <TracesCard />
    </div>
  </div>
</section>
