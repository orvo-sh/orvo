<script lang="ts">
  // Design preview: Scout's index and Overview merged into Home. Data comes
  // from the Cartlane overview fixture and the existing Scout scene only.
  import { useDeploymentMarkers } from '$lib/preferences/deployment-markers';
  import PageContainer from '@app/routes/(dashboard)/a/[app_id]/_components/page-container/page-container.svelte';
  import ChartCard from '@app/routes/(dashboard)/a/[app_id]/overview/_components/chart-card.svelte';
  import { Button } from '@repo/components/ui/button';
  import { Textarea } from '@repo/components/ui/textarea';
  import { formatNumber } from '@repo/utils';
  import {
    IconAlertTriangle,
    IconArrowUp,
    IconChevronRight,
    IconPaperclip
  } from '@tabler/icons-svelte';
  import { FIXED_NOW_MS, overviewData } from '../fixtures/product-fixtures';
  import ScoutScene, { scoutConversation } from './scout-scene.svelte';

  const data = overviewData;
  // Both the sidebar's Home item and the conversation's back link use this.
  const homeHref = '/a/app_orvo/overview';

  let view = $state<{ kind: 'home' } | { kind: 'chat'; prompt?: string }>({
    kind: 'home'
  });
  let draft = $state('');

  const showDeploys = useDeploymentMarkers();
  const visibleMarkers = $derived($showDeploys ? (data.deploymentMarkers ?? []) : []);

  // Same derivations as the Overview route.
  const calculateTrendChange = (current: number, baseline: number) => {
    if (baseline === 0) {
      return current > 0 ? 100 : 0;
    }

    return ((current - baseline) / baseline) * 100;
  };

  const errorRateData = data.traceMetrics.buckets.map((b) => ({
    timestamp: new Date(b.startAtUtc),
    value: b.errorRate * 100
  }));
  const errorRateTrend = {
    change: calculateTrendChange(
      data.traceMetrics.summary.errorRate,
      data.traceMetrics.baselineSummary.errorRate
    )
  };
  const latencyData = data.traceMetrics.buckets.map((b) => ({
    timestamp: new Date(b.startAtUtc),
    value: b.p95LatencyMs
  }));
  const latencyTrend = {
    change: calculateTrendChange(
      data.traceMetrics.summary.p95LatencyMs,
      data.traceMetrics.baselineSummary.p95LatencyMs
    ),
    reverse: true
  };

  // Overview's incident copy, measured from the fixture clock.
  const formatTimeAgo = (value: Date) => {
    const minutes = Math.floor((FIXED_NOW_MS - value.getTime()) / 60_000);
    if (minutes < 60) return `${minutes}m`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h`;
    return `${Math.floor(hours / 24)}d`;
  };

  const submit = () => {
    const prompt = draft.trim();
    if (!prompt) return;
    draft = '';
    view = { kind: 'chat', prompt };
  };

  // Keep Home and the conversation's back link inside the preview.
  $effect(() => {
    const returnHome = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest('a');
      if (link?.getAttribute('href') !== homeHref) return;
      event.preventDefault();
      view = { kind: 'home' };
    };
    window.addEventListener('click', returnHome, true);
    return () => window.removeEventListener('click', returnHome, true);
  });
</script>

{#if view.kind === 'chat'}
  <ScoutScene prompt={view.prompt} back={{ href: homeHref, title: 'Home' }} />
{:else}
  <PageContainer title="Home" contentClass="p-3">
    <div
      class="mx-auto flex w-full max-w-4xl flex-col pt-12 pb-8 md:pt-28"
      data-testid="home-preview"
    >
      <h2
        class="text-foreground mb-6 text-center text-[1.625rem] font-medium tracking-tight text-balance"
      >
        <span class="scout-home-sparkle mr-2 inline-block size-6 align-[-3px]" aria-hidden="true"
        ></span>
        What can Scout help with today?
      </h2>
      <form
        class="bg-card focus-within:border-ring/50 w-full rounded-2xl border p-1.5 transition-colors"
        onsubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Textarea
          bind:value={draft}
          rows={1}
          class="field-sizing-content max-h-40 min-h-10 resize-none border-0 bg-transparent px-1.5 py-2 text-sm leading-5 shadow-none focus-visible:ring-0"
          placeholder="Ask Scout about your telemetry"
          aria-label="Message Scout"
          onkeydown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
              event.preventDefault();
              submit();
            }
          }}
        />
        <div class="flex items-center justify-between gap-2 px-1 pb-0.5">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            class="rounded-xl"
            aria-label="Attach files"
          >
            <IconPaperclip data-slot="button-icon" />
          </Button>
          <Button
            type="submit"
            size="icon-sm"
            class="rounded-xl"
            disabled={!draft.trim()}
            aria-label="Send message"
          >
            <IconArrowUp data-slot="button-icon" />
          </Button>
        </div>
      </form>

      <div class="mt-8 grid min-w-0 grid-cols-1 gap-8 md:grid-cols-2">
        <section class="min-w-0">
          <h2 class="text-muted-foreground px-3 pb-2 text-sm font-normal tracking-tight">
            Open incidents
          </h2>
          <div class="divide-border divide-y border-y">
            {#each data.incidents as incident (incident.id)}
              <button
                type="button"
                class="hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-ring/50 flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                onclick={() => (view = { kind: 'chat' })}
              >
                <IconAlertTriangle
                  class="size-4 shrink-0 text-red-600 dark:text-red-400"
                  aria-hidden="true"
                />
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-sm font-medium">
                    {incident.rule?.name ?? incident.title}
                  </span>
                  <span class="text-muted-foreground block truncate text-xs">
                    {incident.rule ? (incident.rule.metricName ?? 'Metric') : incident.sourceType}
                    {#if incident.lastObservedValue !== null}
                      · value {formatNumber(incident.lastObservedValue)}
                    {/if}
                    · open for {formatTimeAgo(incident.openedAt)}
                  </span>
                </span>
                <IconChevronRight class="text-muted-foreground size-4 shrink-0" />
              </button>
            {:else}
              <p class="px-3 py-2.5 text-sm text-muted-foreground">No open incidents.</p>
            {/each}
          </div>
        </section>

        <section class="min-w-0">
          <h2 class="text-muted-foreground px-3 pb-2 text-sm font-normal tracking-tight">
            Recent conversations
          </h2>
          <div class="divide-border divide-y border-y">
            <button
              type="button"
              class="hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-ring/50 flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
              onclick={() => (view = { kind: 'chat' })}
            >
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm font-medium">
                  {scoutConversation.title}
                </span>
                <span class="text-muted-foreground block truncate text-xs">
                  {scoutConversation.question}
                </span>
              </span>
              <IconChevronRight class="text-muted-foreground size-4 shrink-0" />
            </button>
          </div>
        </section>
      </div>

      <section class="mt-14 md:mt-20">
        <div class="flex items-center justify-between pb-3">
          <h2 class="text-muted-foreground px-3 text-sm font-normal tracking-tight">Health</h2>
          <span class="text-muted-foreground px-3 text-xs">Last hour</span>
        </div>
        <div class="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">
          <ChartCard
            title="Error rate"
            data={errorRateData}
            color="var(--color-destructive)"
            valueFormatter={(v) => `${v.toFixed(2)}%`}
            summaryValue={data.traceMetrics.summary.errorRate * 100}
            trend={errorRateTrend}
            yDomain={[0, null]}
            yFormat={(v) => `${v.toFixed(1)}%`}
            markers={visibleMarkers}
            appId="app_orvo"
            loading={false}
          />
          <ChartCard
            title="p95 latency"
            data={latencyData}
            color="var(--color-primary)"
            valueFormatter={(v) => `${Math.round(v)}ms`}
            summaryValue={data.traceMetrics.summary.p95LatencyMs}
            trend={latencyTrend}
            yFormat={(v) => `${Math.round(v)} ms`}
            yDomain={[0, null]}
            markers={visibleMarkers}
            appId="app_orvo"
            loading={false}
          />
        </div>
      </section>
    </div>
  </PageContainer>
{/if}

<style>
  .scout-home-sparkle {
    background: conic-gradient(
      #60a5fa,
      #22d3ee,
      #4ade80,
      #facc15,
      #fb923c,
      #f472b6,
      #a78bfa,
      #60a5fa
    );
    mask: center / contain no-repeat
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M21 12c-6.597 0 -9 2.403 -9 9c0 -6.597 -2.403 -9 -9 -9c6.597 0 9 -2.403 9 -9c0 6.597 2.403 9 9 9' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  }

  @media (forced-colors: active) {
    .scout-home-sparkle {
      forced-color-adjust: none;
      background: CanvasText;
    }
  }
</style>
