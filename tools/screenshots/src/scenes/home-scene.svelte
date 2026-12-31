<script lang="ts">
  // Design preview: Scout's index and Overview merged into Home. Data comes
  // from the Cartlane overview fixture and the existing Scout scene. Add
  // &state=quiet, &state=busy, or &state=new to review the other states.
  import { useDeploymentMarkers } from '$lib/preferences/deployment-markers';
  import PageContainer from '@app/routes/(dashboard)/a/[app_id]/_components/page-container/page-container.svelte';
  import { OnboardingBanner } from '@app/routes/(dashboard)/a/[app_id]/overview/_components/onboarding-banner';
  import { Button } from '@repo/components/ui/button';
  import { Textarea } from '@repo/components/ui/textarea';
  import { formatNumber } from '@repo/utils';
  import {
    IconAlertTriangle,
    IconArrowUp,
    IconChevronRight,
    IconCircleCheck,
    IconMessageCircle,
    IconPaperclip
  } from '@tabler/icons-svelte';
  import { FIXED_NOW_MS, alertsData, overviewData } from '../fixtures/product-fixtures';
  import HomeHealth from './home-health.svelte';
  import ScoutScene, { scoutConversation } from './scout-scene.svelte';

  const previewState = new URLSearchParams(window.location.search).get('state');
  // Both the sidebar's Home item and the conversation's back link use this.
  const homeHref = '/a/app_orvo/overview';
  const listLimit = 3;

  let view = $state<{ kind: 'home' } | { kind: 'chat'; prompt?: string }>({
    kind: 'home'
  });
  let draft = $state('');

  const showDeploys = useDeploymentMarkers();
  const markers = $derived(
    $showDeploys && previewState !== 'quiet' ? (overviewData.deploymentMarkers ?? []) : []
  );

  const incidents = (() => {
    if (previewState === 'quiet') return [];
    if (previewState !== 'busy') return overviewData.incidents;
    // The busy state opens an incident for every other alert in the fixtures.
    return [
      ...overviewData.incidents,
      ...alertsData.alertRulesResult.data.rules
        .filter((rule) => rule.name !== overviewData.incidents[0].title)
        .map((rule, index) => ({
          ...overviewData.incidents[0],
          id: rule.id,
          title: rule.name,
          rule: { id: rule.id, name: rule.name, metricName: rule.metricName },
          lastObservedValue: null,
          openedAt: new Date(FIXED_NOW_MS - (index + 1) * 95 * 60_000)
        }))
    ];
  })();
  const conversations =
    previewState === 'busy'
      ? [
          scoutConversation,
          {
            title: 'Why nightly billing sync missed its last two check-ins on production',
            question: 'Did the job crash, or did it never start?'
          },
          { title: 'Slow payments latency', question: 'Which spans got slower this week?' }
        ]
      : [scoutConversation];

  // A calm hour repeats the buckets from before the deploy.
  const buckets = overviewData.traceMetrics.buckets.map((bucket, index, all) =>
    previewState === 'quiet' ? { ...all[index % 21], startAtUtc: bucket.startAtUtc } : bucket
  );
  const baseline = overviewData.traceMetrics.baselineSummary;
  const current = previewState === 'quiet' ? baseline : overviewData.traceMetrics.summary;
  const alertingMetric = incidents[0]?.rule?.metricName;
  const lanes = [
    {
      label: 'Error rate',
      points: buckets.map((b) => ({ at: Date.parse(b.startAtUtc), value: b.errorRate * 100 })),
      current: current.errorRate * 100,
      baseline: baseline.errorRate * 100,
      format: (value: number) => `${value.toFixed(2)}%`,
      alerting: alertingMetric === '$request.error_rate'
    },
    {
      label: 'p95 latency',
      points: buckets.map((b) => ({ at: Date.parse(b.startAtUtc), value: b.p95LatencyMs })),
      current: current.p95LatencyMs,
      baseline: baseline.p95LatencyMs,
      format: (value: number) => `${Math.round(value)} ms`,
      alerting: alertingMetric === '$request.duration'
    }
  ];

  // The prompt pairs the newest incident with a deploy from the 15 minutes before it.
  const suspect = $derived(
    markers.find((marker) => {
      const lead = incidents[0]
        ? incidents[0].openedAt.getTime() - new Date(marker.deployedAt).getTime()
        : -1;
      return lead >= 0 && lead <= 15 * 60_000;
    })
  );
  const suggestion = $derived(
    suspect
      ? {
          prompt: `Did ${suspect.service} ${suspect.version} cause the ${incidents[0].title.toLowerCase()}?`,
          reason: `Shipped ${Math.round((incidents[0].openedAt.getTime() - new Date(suspect.deployedAt).getTime()) / 60_000)}m before the incident`
        }
      : incidents[0]
        ? { prompt: `What is behind the ${incidents[0].title.toLowerCase()}?`, reason: null }
        : { prompt: 'What changed in the last 24 hours?', reason: null }
  );

  const describeIncident = (incident: (typeof incidents)[number]) => {
    const minutes = Math.floor((FIXED_NOW_MS - incident.openedAt.getTime()) / 60_000);
    const age = minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h`;
    const value =
      incident.lastObservedValue === null
        ? null
        : incident.rule?.metricName === '$request.error_rate'
          ? `Error rate ${incident.lastObservedValue}%`
          : `${incident.rule?.metricName ?? 'Value'} ${formatNumber(incident.lastObservedValue)}`;
    return [value, `open for ${age}`].filter(Boolean).join(' · ').replace(/^o/, 'O');
  };

  const ask = (prompt: string) => {
    if (!prompt.trim()) return;
    draft = '';
    view = { kind: 'chat', prompt: prompt.trim() };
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

{#snippet row(title: string, detail: string)}
  <span class="min-w-0 flex-1">
    <span class="block truncate text-sm font-medium">{title}</span>
    <span class="text-muted-foreground mt-0.5 block truncate text-xs tabular-nums">{detail}</span>
  </span>
  <IconChevronRight
    class="text-muted-foreground size-4 shrink-0 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
    aria-hidden="true"
  />
{/snippet}

{#if view.kind === 'chat'}
  <ScoutScene prompt={view.prompt} back={{ href: homeHref, title: 'Home' }} />
{:else}
  <PageContainer title="Home" contentClass="p-3">
    <div
      class="mx-auto flex w-full max-w-4xl flex-col pt-10 pb-10 md:pt-20"
      data-testid="home-preview"
    >
      <h2
        class="text-foreground mb-7 text-center text-2xl font-semibold tracking-tight text-balance md:text-[1.75rem]"
      >
        What can Scout help with today?
      </h2>

      <div class="bg-secondary/70 rounded-[1.25rem] border p-1">
        <form
          class="bg-card focus-within:border-ring/50 rounded-2xl border p-1.5 shadow-sm transition-colors"
          onsubmit={(event) => {
            event.preventDefault();
            ask(draft);
          }}
        >
          <Textarea
            bind:value={draft}
            rows={1}
            class="field-sizing-content max-h-40 min-h-11 resize-none border-0 bg-transparent px-2.5 py-2.5 text-base leading-5 shadow-none focus-visible:ring-0 md:text-sm"
            placeholder="Ask Scout about your telemetry"
            aria-label="Message Scout"
            onkeydown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
                event.preventDefault();
                ask(draft);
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
        {#if previewState !== 'new'}
          <button
            type="button"
            class="group focus-visible:ring-ring/50 flex w-full items-center gap-2.5 rounded-2xl px-4 py-2.5 text-left text-sm outline-none focus-visible:ring-2"
            onclick={() => ask(suggestion.prompt)}
          >
            <span class="scout-home-sparkle size-4 shrink-0" aria-hidden="true"></span>
            <span class="min-w-0 flex-1 group-hover:underline group-hover:underline-offset-4"
              ><span class="text-muted-foreground">“</span>{suggestion.prompt}<span
                class="text-muted-foreground">”</span
              ></span
            >
            {#if suggestion.reason}
              <span class="text-muted-foreground hidden shrink-0 text-xs tabular-nums md:block"
                >{suggestion.reason}</span
              >
            {/if}
          </button>
        {/if}
      </div>

      {#if previewState === 'new'}
        <div class="mt-10">
          <OnboardingBanner ingestionKey="orvo_demo_key" />
        </div>
      {:else}
        <div class="mt-10 grid min-w-0 grid-cols-1 gap-x-10 gap-y-8 md:grid-cols-2">
          <section class="min-w-0">
            <div class="flex h-8 items-center justify-between">
              <h2 class="text-sm font-medium">Open incidents</h2>
              {#if incidents.length > listLimit}
                <a
                  href="?scene=incidents-docs"
                  class="text-muted-foreground hover:text-foreground text-xs"
                  >View all {incidents.length}</a
                >
              {/if}
            </div>
            <div class="divide-border divide-y border-t">
              {#each incidents.slice(0, listLimit) as incident (incident.id)}
                <a
                  href="?scene=incidents-docs"
                  class="group focus-visible:ring-ring/50 flex w-full items-center gap-3 rounded-sm py-3 outline-none focus-visible:ring-2"
                >
                  <IconAlertTriangle
                    class="size-4 shrink-0 text-red-600 dark:text-red-400"
                    aria-hidden="true"
                  />
                  {@render row(incident.title, describeIncident(incident))}
                </a>
              {:else}
                <p class="text-muted-foreground flex items-center gap-3 py-3 text-sm">
                  <IconCircleCheck
                    class="size-4 shrink-0 text-green-700 dark:text-green-400"
                    aria-hidden="true"
                  />
                  No open incidents
                </p>
              {/each}
            </div>
          </section>

          <section class="min-w-0">
            <h2 class="flex h-8 items-center text-sm font-medium">Recent conversations</h2>
            <div class="divide-border divide-y border-t">
              {#each conversations.slice(0, listLimit) as conversation (conversation.title)}
                <button
                  type="button"
                  class="group focus-visible:ring-ring/50 flex w-full items-center gap-3 rounded-sm py-3 text-left outline-none focus-visible:ring-2"
                  onclick={() => (view = { kind: 'chat' })}
                >
                  <IconMessageCircle
                    class="text-muted-foreground size-4 shrink-0"
                    aria-hidden="true"
                  />
                  {@render row(conversation.title, conversation.question)}
                </button>
              {/each}
            </div>
          </section>
        </div>

        <section class="mt-10">
          <div class="flex h-8 items-center justify-between">
            <h2 class="text-sm font-medium">Health</h2>
            <span class="text-muted-foreground text-xs">Last hour</span>
          </div>
          <div class="mt-1">
            <HomeHealth {lanes} {markers} incident={incidents[0] ?? null} />
          </div>
        </section>
      {/if}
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
