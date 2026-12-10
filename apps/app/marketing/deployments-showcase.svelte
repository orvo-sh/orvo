<script lang="ts">
  import { Badge } from "@repo/components/ui/badge";
  import { Button } from "@repo/components/ui/button";
  import * as Card from "@repo/components/ui/card";
  import * as Tabs from "@repo/components/ui/tabs";
  import {
    IconArrowUpRight,
    IconCheck,
    IconCircleDashed,
    IconCode,
    IconCopy,
    IconExternalLink,
    IconGitCommit,
    IconHistory,
    IconList,
    IconRefresh,
    IconSparkle,
    IconTrendingDown,
    IconTrendingUp,
    IconX,
  } from "@tabler/icons-svelte";
  import PageContainer from "../src/routes/(dashboard)/a/[app_id]/_components/page-container/page-container.svelte";
  import DeploymentAuthor from "../src/routes/(dashboard)/a/[app_id]/deployments/_components/deployment-author.svelte";
  import DeploymentStatusBadge from "../src/routes/(dashboard)/a/[app_id]/deployments/_components/deployment-status-badge.svelte";
  import ChartCard from "../src/routes/(dashboard)/a/[app_id]/overview/_components/chart-card.svelte";
  import { cartlaneDeployments } from "./fixtures";

  let { mode }: { mode: "list" | "detail" } = $props();

  const detailDeployment = cartlaneDeployments[0];
  const deployMs = new Date(detailDeployment.deployedAt).getTime();

  const makeSeries = (beforeBase: number, afterBase: number, jitter: number) =>
    Array.from({ length: 30 }, (_, index) => {
      const ts = new Date(deployMs - (15 - index) * 60_000);
      const isAfter = index >= 15;
      const wave = ((index * 7) % 5) - 2;
      return {
        timestamp: ts,
        value: Math.max(0, (isAfter ? afterBase : beforeBase) + wave * jitter),
      };
    });

  const errorSeries = makeSeries(0.42, 2.38, 0.08);
  const latencySeries = makeSeries(192, 418, 12);
  const throughputSeries = makeSeries(442, 428, 8);
</script>

{#if mode === "list"}
  <PageContainer
    title="Deployments"
    contentClass="min-h-0 p-0! gap-0 overflow-hidden"
  >
    {#snippet actions()}
      <Button variant="outline" size="sm">
        <IconCode data-slot="button-icon" />
        Setup
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label="Refresh deployments">
        <IconRefresh data-slot="button-icon" />
      </Button>
    {/snippet}

    <Tabs.Root value="all" class="flex min-h-0 flex-1 flex-col gap-0">
      <Tabs.List
        variant="line"
        class="flex h-13! w-full justify-start border-b px-3"
      >
        <Tabs.Trigger value="all" class="px-3">
          <IconList class="size-3.5" />
          All
          <span
            class="items-center justify-center rounded-sm border border-primary/40 bg-primary/10 px-1 font-mono text-xs text-blue-800 tabular-nums"
            >{cartlaneDeployments.length}</span
          >
        </Tabs.Trigger>
        <Tabs.Trigger value="success" class="px-3">
          <IconCheck class="size-3.5" />
          Success
          <span
            class="items-center justify-center rounded-sm border border-emerald-600/40 bg-emerald-600/10 px-1 font-mono text-xs text-emerald-700 tabular-nums"
            >4</span
          >
        </Tabs.Trigger>
        <Tabs.Trigger value="failed" class="px-3">
          <IconX class="size-3.5" />
          Failed
          <span
            class="items-center justify-center rounded-sm border border-destructive/40 bg-destructive/10 px-1 font-mono text-xs text-destructive tabular-nums"
            >1</span
          >
        </Tabs.Trigger>
        <Tabs.Trigger value="in_progress" class="px-3">
          <IconCircleDashed class="size-3.5" />
          In progress
          <span
            class="items-center justify-center rounded-sm border border-amber-500/40 bg-amber-500/10 px-1 font-mono text-xs text-amber-700 tabular-nums"
            >0</span
          >
        </Tabs.Trigger>
        <Tabs.Trigger value="rolled_back" class="px-3">
          <IconHistory class="size-3.5" />
          Rolled back
          <span
            class="items-center justify-center rounded-sm border border-muted-foreground/30 bg-muted-foreground/8 px-1 font-mono text-xs text-muted-foreground tabular-nums"
            >0</span
          >
        </Tabs.Trigger>
      </Tabs.List>

      <div class="flex flex-wrap items-center gap-2 border-b px-3 py-2.5">
        <Badge variant="outline" class="h-8 rounded-md px-3 font-normal">
          All services
        </Badge>
        <Badge variant="outline" class="h-8 rounded-md px-3 font-normal">
          production
        </Badge>
        <Badge variant="outline" class="h-8 rounded-md px-3 font-normal">
          Last 7 days
        </Badge>
      </div>

      <div class="flex flex-col gap-3 p-3">
        <Card.Root class="gap-0 divide-y overflow-hidden rounded-xl p-0">
          {#each cartlaneDeployments as dep, index (dep.id)}
            <div
              class="flex items-center justify-between gap-4 px-4 py-3"
            >
              <div class="min-w-0 flex-1 space-y-1">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="font-semibold text-foreground">{dep.version}</span>
                  {#if dep.commitSha}
                    <span
                      class="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground"
                    >
                      <IconGitCommit class="size-3" />
                      {dep.commitSha.slice(0, 7)}
                    </span>
                  {/if}
                  <span class="text-xs font-medium text-secondary-foreground">
                    {dep.service}
                  </span>
                  <span
                    class="rounded-md border px-1.5 py-0.5 text-[11px] text-muted-foreground"
                  >
                    {dep.environment}
                  </span>
                </div>
                {#if dep.commitMessage}
                  <p class="truncate text-xs text-muted-foreground">
                    {dep.commitMessage}
                  </p>
                {/if}
              </div>

              <div class="flex shrink-0 items-center gap-4 text-xs text-muted-foreground">
                <div class="max-w-36">
                  <DeploymentAuthor
                    author={dep.author}
                    avatarUrl={dep.authorAvatarUrl}
                    size="xs"
                  />
                </div>
                <DeploymentStatusBadge status={dep.status} />
                <span class="min-w-16 text-right tabular-nums">
                  {["6m ago", "2h ago", "5h ago", "1d ago", "2d ago"][index] ?? "2d ago"}
                </span>
              </div>
            </div>
          {/each}
        </Card.Root>
      </div>
    </Tabs.Root>
  </PageContainer>
{:else}
  <PageContainer
    title={detailDeployment.version}
    back={{ href: "/a/app_orvo/deployments", title: "Deployments" }}
    contentClass="px-4 py-6 sm:px-6 sm:py-7"
    scout={{} as never}
  >
    {#snippet actions()}
      <Button variant="outline" size="sm">
        <IconCopy data-slot="button-icon" />
        Copy SHA
      </Button>
      <Button variant="outline" size="sm">
        View commit
        <IconExternalLink data-slot="button-icon" />
      </Button>
    {/snippet}

    <div class="flex w-full max-w-5xl flex-col gap-7">
      <section class="space-y-3">
        <div class="flex flex-wrap items-center gap-3 text-sm">
          <DeploymentStatusBadge status={detailDeployment.status} />
          <span class="font-medium text-foreground">
            {detailDeployment.service}
          </span>
          <span class="rounded-md border px-1.5 py-0.5 text-xs text-muted-foreground">
            {detailDeployment.environment}
          </span>
          <span class="text-muted-foreground tabular-nums">
            Deployed Nov 26, 2026, 12:24 PM (6m ago)
          </span>
        </div>
        <p class="text-sm text-foreground">{detailDeployment.commitMessage}</p>
        <div class="flex items-center gap-4 text-xs text-muted-foreground">
          <DeploymentAuthor
            author={detailDeployment.author}
            avatarUrl={detailDeployment.authorAvatarUrl}
            size="sm"
          />
          <span class="inline-flex items-center gap-1 font-mono">
            <IconGitCommit class="size-3.5" />
            {detailDeployment.commitSha?.slice(0, 12)}
          </span>
        </div>
      </section>

      <section class="space-y-4 border-t pt-5">
        <div class="flex items-center justify-between gap-3">
          <div>
            <h2 class="text-sm font-medium">Performance comparison</h2>
            <p class="text-xs text-muted-foreground">
              Comparing 15m before vs after deployment
            </p>
          </div>
          <div class="flex gap-1 rounded-lg border bg-secondary p-0.75">
            {#each ["15m", "30m", "1h", "6h", "24h"] as w}
              <Button
                class="h-6"
                variant={w === "15m" ? "default" : "ghost"}
                size="sm"
              >
                {w}
              </Button>
            {/each}
          </div>
        </div>

        <div class="grid gap-3 sm:grid-cols-3">
          <div class="rounded-xl border bg-card p-4">
            <p class="text-xs text-muted-foreground">Error rate</p>
            <div class="mt-1.5 flex items-baseline justify-between gap-2">
              <span class="text-xl font-semibold tabular-nums">2.38%</span>
              <span class="inline-flex items-center gap-0.5 text-xs font-medium text-destructive tabular-nums">
                <IconTrendingUp class="size-3.5" />
                +466.7%
              </span>
            </div>
            <p class="mt-1 text-xs text-muted-foreground tabular-nums">
              Before: 0.42%
            </p>
          </div>
          <div class="rounded-xl border bg-card p-4">
            <p class="text-xs text-muted-foreground">p95 latency</p>
            <div class="mt-1.5 flex items-baseline justify-between gap-2">
              <span class="text-xl font-semibold tabular-nums">418 ms</span>
              <span class="inline-flex items-center gap-0.5 text-xs font-medium text-destructive tabular-nums">
                <IconTrendingUp class="size-3.5" />
                +117.7%
              </span>
            </div>
            <p class="mt-1 text-xs text-muted-foreground tabular-nums">
              Before: 192 ms · p50: 44 ms → 96 ms
            </p>
          </div>
          <div class="rounded-xl border bg-card p-4">
            <p class="text-xs text-muted-foreground">Throughput</p>
            <div class="mt-1.5 flex items-baseline justify-between gap-2">
              <span class="text-xl font-semibold tabular-nums">428.0/min</span>
              <span class="inline-flex items-center gap-0.5 text-xs font-medium text-muted-foreground tabular-nums">
                <IconTrendingDown class="size-3.5" />
                -3.2%
              </span>
            </div>
            <p class="mt-1 text-xs text-muted-foreground tabular-nums">
              Before: 442.0/min
            </p>
          </div>
        </div>

        <div class="grid gap-3 lg:grid-cols-3">
          <ChartCard
            title="Error rate"
            data={errorSeries}
            color="var(--color-destructive)"
            valueFormatter={(v) => `${v.toFixed(2)}%`}
            summaryValue={2.38}
            yDomain={[0, null]}
            yFormat={(v) => `${v.toFixed(1)}%`}
            markers={[detailDeployment]}
            appId="app_orvo"
            highlightDeploymentId={detailDeployment.id}
            loading={false}
          />
          <ChartCard
            title="p95 latency"
            data={latencySeries}
            color="var(--color-primary)"
            valueFormatter={(v) => `${Math.round(v)}ms`}
            summaryValue={418}
            yDomain={[0, null]}
            yFormat={(v) => `${Math.round(v)} ms`}
            markers={[detailDeployment]}
            appId="app_orvo"
            highlightDeploymentId={detailDeployment.id}
            loading={false}
          />
          <ChartCard
            title="Throughput"
            data={throughputSeries}
            color="var(--color-chart-2)"
            valueFormatter={(v) => `${v.toFixed(1)}/min`}
            summaryValue={428}
            yDomain={[0, null]}
            yFormat={(v) => `${Math.round(v)}/m`}
            markers={[detailDeployment]}
            appId="app_orvo"
            highlightDeploymentId={detailDeployment.id}
            loading={false}
          />
        </div>
      </section>

      <div class="grid gap-8 border-t pt-5 lg:grid-cols-[1fr_1.2fr]">
        <section class="space-y-3">
          <h2 class="text-sm font-medium">Explore telemetry</h2>
          <div class="flex flex-wrap gap-2">
            <Button variant="outline" size="sm">
              Traces <IconArrowUpRight data-slot="button-icon" />
            </Button>
            <Button variant="outline" size="sm">
              Error traces <IconArrowUpRight data-slot="button-icon" />
            </Button>
            <Button variant="outline" size="sm">
              Logs <IconArrowUpRight data-slot="button-icon" />
            </Button>
            <Button variant="outline" size="sm">
              <IconSparkle data-slot="button-icon" /> Ask Scout
            </Button>
          </div>
        </section>
        <section class="space-y-3">
          <div class="flex items-baseline justify-between">
            <h2 class="text-sm font-medium">Related incidents</h2>
            <span class="text-xs text-muted-foreground">30m before to 2h after</span>
          </div>
          <div class="flex items-start justify-between gap-3 py-2 text-sm">
            <div>
              <div class="flex items-center gap-2">
                <span class="size-1.5 rounded-full bg-destructive"></span>
                <span class="font-medium">Payments checkout error rate &gt; 2%</span>
              </div>
              <p class="text-xs text-muted-foreground">
                Open · critical · payments-service
              </p>
            </div>
            <span class="text-xs text-muted-foreground tabular-nums">4m after</span>
          </div>
        </section>
      </div>
    </div>
  </PageContainer>
{/if}
