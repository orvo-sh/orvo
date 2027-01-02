<script lang="ts">
  import { NodejsIcon } from '@repo/components/icons/nodejs';
  import { PostgresqlIcon } from '@repo/components/icons/postgresql';
  import { StripeIcon } from '@repo/components/icons/stripe';
  import DetailCard from '../../_components/app-ui/detail-card.svelte';
  import Segmented from '../../_components/app-ui/segmented.svelte';
  import { failedCheckout, healthyCheckout } from '../../_components/app-ui/spans';
  import Waterfall from '../../_components/app-ui/waterfall.svelte';

  const releases = {
    'v2.14.2': { spans: healthyCheckout, open: 'stripe', at: Date.UTC(2026, 10, 26, 14, 19, 12) },
    'v2.14.3': { spans: failedCheckout, open: 'pool', at: Date.UTC(2026, 10, 26, 14, 29, 48) }
  };
  type Version = keyof typeof releases;
  const options = (Object.keys(releases) as Version[]).map((value) => ({
    value,
    label: `payments ${value}`
  }));
  const technologies = {
    nodejs: { name: 'Node.js', icon: NodejsIcon },
    postgresql: { name: 'PostgreSQL', icon: PostgresqlIcon },
    stripe: { name: 'Stripe', icon: StripeIcon }
  };

  let version = $state<Version>('v2.14.3');
  let picked = $state<Record<Version, string>>({
    'v2.14.2': releases['v2.14.2'].open,
    'v2.14.3': releases['v2.14.3'].open
  });
  const trace = $derived(releases[version]);
  const span = $derived(trace.spans.find(({ id }) => id === picked[version])!);
  const technology = $derived(
    span.icon && span.icon !== 'http' ? technologies[span.icon] : undefined
  );
  const duration = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${ms}ms`);
  const clock = (offset: number) =>
    `Nov 26, 2026, ${new Date(trace.at + offset).toISOString().slice(11, 23)}`;
  const overview = $derived([
    { label: 'Status', value: span.error ? `Error - ${span.error}` : 'OK' },
    { label: 'Kind', value: span.kind ?? 'Internal' },
    { label: 'Duration', value: duration(span.ms) },
    { label: 'Start', value: clock(span.start) },
    { label: 'End', value: clock(span.start + span.ms) },
    { label: 'Service', value: span.service ?? 'checkout-api' }
  ]);
  const attributes = $derived(
    Object.entries(span.attributes ?? {}).map(([label, value]) => ({ label, value }))
  );
</script>

<div class="border-foreground/20 bg-background overflow-hidden rounded-xl border">
  <div class="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
    <p class="text-sm">
      <span class="text-muted-foreground">Traces</span>
      <span class="text-muted-foreground/60 px-1.5" aria-hidden="true">/</span>
      POST /v1/checkout
    </p>
    <Segmented {options} bind:value={version} label="Payments release" />
  </div>
  <div class="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_21rem]">
    <Waterfall
      spans={trace.spans}
      total={trace.spans[0]!.ms}
      selected={span.id}
      onselect={(id) => (picked[version] = id)}
      column="w-[236px] md:w-[17.5rem]"
    />
    <div
      class="border-t lg:relative lg:border-t-0 lg:border-l"
      role="region"
      aria-label="Span details"
      aria-live="polite"
    >
      <!-- As tall as the waterfall on wide screens, with the rest a scroll away, as in the app. -->
      <div class="lg:absolute lg:inset-0 lg:overflow-y-auto">
        <p class="border-b px-4 py-3 text-sm">{span.name}</p>
        <div class="flex flex-col gap-3 p-3 pt-1">
          {#if technology}
            <p class="text-secondary-foreground flex items-center gap-2 px-2 pt-2 text-xs">
              <technology.icon class="size-4 rounded-[3px]" alt="" />{technology.name}
            </p>
          {/if}
          <DetailCard title="Overview" fields={overview} />
          {#if attributes.length}<DetailCard title="Span attributes" fields={attributes} />{/if}
        </div>
      </div>
    </div>
  </div>
</div>
