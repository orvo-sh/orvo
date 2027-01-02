<script lang="ts">
  import '@fontsource-variable/geist';
  import { worstComponentStatus, type ComponentStatus } from '@repo/uptime-core';

  import { overallLabels, postStatusLabels, statusLabels } from './labels';
  import { renderMarkdown } from './markdown';
  import type { LoadedPage } from './server/page';
  import StatusIcon from './status-icon.svelte';

  let { page }: { page: LoadedPage } = $props();

  type Component = LoadedPage['components'][number];
  type Post = LoadedPage['snapshot']['posts'][number];
  type Day = Component['days'][number];

  const HISTORY_DAYS = 14;
  const DAY_MS = 86_400_000;

  const meta = $derived(page.snapshot.page);
  const now = $derived(Date.parse(page.snapshot.generatedAt));

  // Components, in publish order, grouped where a group name is set.
  const sections = $derived.by(() => {
    const out: (
      | { kind: 'single'; component: Component }
      | { kind: 'group'; name: string; components: Component[] }
    )[] = [];
    for (const component of page.components) {
      if (!component.group) {
        out.push({ kind: 'single', component });
        continue;
      }
      const existing = out.find((item) => item.kind === 'group' && item.name === component.group);
      if (existing?.kind === 'group') existing.components.push(component);
      else out.push({ kind: 'group', name: component.group, components: [component] });
    }
    return out;
  });

  // Posts: what's happening now, what's planned, and the last two weeks.
  const isClosed = (post: Post) => post.resolvedAt !== null || post.status === 'completed';
  const isUpcoming = (post: Post) =>
    post.kind === 'maintenance' &&
    post.status === 'scheduled' &&
    post.startsAt !== null &&
    Date.parse(post.startsAt) > now;
  const isLapsedMaintenance = (post: Post) =>
    post.kind === 'maintenance' &&
    post.status === 'scheduled' &&
    post.endsAt !== null &&
    Date.parse(post.endsAt) <= now;

  const activePosts = $derived(
    page.snapshot.posts.filter(
      (post) => !isClosed(post) && !isUpcoming(post) && !isLapsedMaintenance(post)
    )
  );
  const upcomingPosts = $derived(
    page.snapshot.posts
      .filter(isUpcoming)
      .toSorted((left, right) => Date.parse(left.startsAt!) - Date.parse(right.startsAt!))
  );
  const pastPosts = $derived(
    page.snapshot.posts.filter(
      (post) => !activePosts.includes(post) && !upcomingPosts.includes(post)
    )
  );

  const utcDay = (time: number) => new Date(time).toISOString().slice(0, 10);
  const postDay = (post: Post) =>
    utcDay(
      Date.parse(post.kind === 'maintenance' && post.startsAt ? post.startsAt : post.createdAt)
    );

  const historyDays = $derived(
    Array.from({ length: HISTORY_DAYS }, (_, index) => {
      const date = utcDay(now - index * DAY_MS);
      return { date, posts: pastPosts.filter((post) => postDay(post) === date) };
    })
  );

  const formatTime = (value: string) =>
    new Intl.DateTimeFormat('en', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: 'UTC',
      timeZoneName: 'short'
    }).format(new Date(value));

  const formatDay = (date: string, withYear = false) =>
    new Intl.DateTimeFormat('en', {
      month: 'short',
      day: 'numeric',
      ...(withYear ? { year: 'numeric' } : {}),
      timeZone: 'UTC'
    }).format(new Date(`${date}T00:00:00Z`));

  const formatPercent = (value: number) =>
    value >= 99.995 ? '100%' : `${value.toFixed(value >= 99 ? 2 : 1)}%`;

  const headline = $derived.by(() => {
    if (page.delayed) {
      return {
        status: 'unknown' as ComponentStatus,
        title: 'Status data is delayed',
        detail: `We can't confirm the current status right now${
          page.delayedSince
            ? `. The last confirmed update was ${formatTime(page.delayedSince)}`
            : ''
        }. Monitored services show as unknown until updates resume.`
      };
    }
    const details: Record<ComponentStatus, string> = {
      operational: "We're not aware of any issues affecting our systems.",
      degraded: 'Some systems are slower than usual. We are looking into it.',
      partial_outage: 'Some systems are unavailable. We are working on a fix.',
      major_outage: 'Major systems are unavailable. We are working on a fix.',
      maintenance: 'Planned maintenance is in progress.',
      unknown: 'The current status is unknown.'
    };
    return {
      status: page.overall,
      title: overallLabels[page.overall],
      detail: details[page.overall]
    };
  });

  const rangeLabel = (component: Component) =>
    component.days.length > 0
      ? `${formatDay(component.days[0]!.date)} – ${formatDay(component.days.at(-1)!.date, true)}`
      : '';

  const dayStatus = (day: Day): ComponentStatus | 'empty' => {
    if (day.status && day.status !== 'operational') return day.status;
    if (day.uptime === null) return day.status ?? 'empty';
    if (day.uptime >= 99.9) return 'operational';
    if (day.uptime >= 99) return 'degraded';
    if (day.uptime >= 95) return 'partial_outage';
    return 'major_outage';
  };

  const dayNote = (day: Day) => {
    const status = dayStatus(day);
    if (status === 'empty') return 'No data for this day';
    if (status === 'operational') return 'No downtime recorded';
    return statusLabels[status];
  };

  const groupStatus = (components: Component[]) =>
    worstComponentStatus(components.map((component) => component.status));

  const legend = [
    'operational',
    'degraded',
    'partial_outage',
    'major_outage',
    'maintenance'
  ] as const;
</script>

<svelte:head>
  <title>{meta.title}</title>
  <meta
    name="description"
    content={meta.description ?? `Live status and incident history for ${meta.title}.`}
  />
  <meta http-equiv="refresh" content="60" />
  <link
    rel="alternate"
    type="application/atom+xml"
    title={`${meta.title} updates`}
    href="feed.xml"
  />
</svelte:head>

{#snippet bars(component: Component)}
  {#if component.days.some((day) => day.uptime !== null || day.status !== null)}
    <div
      class="bars"
      role="img"
      aria-label={component.uptime === null
        ? `No uptime data for ${component.name}`
        : `${formatPercent(component.uptime)} uptime over ${component.days.length} days`}
    >
      {#each component.days as day, index (day.date)}
        {@const status = dayStatus(day)}
        <span
          class="bar"
          data-status={status}
          data-edge={index < 8 || index === component.days.length - 30
            ? 'start'
            : index > component.days.length - 9
              ? 'end'
              : undefined}
          data-older={index < component.days.length - 30 ? '' : undefined}
        >
          <span class="tip" aria-hidden="true">
            <strong>{formatDay(day.date, true)}</strong>
            <span class="tip-row">
              {#if status !== 'empty'}<StatusIcon {status} size={13} />{/if}
              {dayNote(day)}
            </span>
            {#if day.uptime !== null}<span class="tip-muted"
                >{formatPercent(day.uptime)} uptime</span
              >{/if}
          </span>
        </span>
      {/each}
    </div>
    <div class="bars-axis" aria-hidden="true">
      <span class="axis-wide">{component.days.length} days ago</span>
      <span class="axis-narrow">{Math.min(30, component.days.length)} days ago</span>
      <span class="axis-rule"></span>
      {#if component.uptime !== null}
        <span>{formatPercent(component.uptime)} uptime</span>
        <span class="axis-rule"></span>
      {/if}
      <span>Today</span>
    </div>
  {/if}
{/snippet}

{#snippet componentRow(component: Component, nested: boolean)}
  <div class="row" class:nested>
    <div class="row-head">
      <span class="row-name">
        {component.name}
        {#if component.description}
          <button type="button" class="hint" aria-label={component.description}>
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="8" cy="8" r="6.25" /><path d="M8 7.2v3.6M8 5.1v.1" />
            </svg>
            <span class="tip hint-tip" aria-hidden="true">{component.description}</span>
          </button>
        {/if}
      </span>
      <span class="row-status" data-status={component.status}>
        {statusLabels[component.status]}
        <StatusIcon status={component.status} />
      </span>
    </div>
    {@render bars(component)}
  </div>
{/snippet}

{#snippet postUpdates(post: Post)}
  <ol class="updates">
    {#each post.updates as update (update.at)}
      <li>
        <p class="update-meta">
          <strong>{postStatusLabels[update.status]}</strong>
          <time datetime={update.at}>{formatTime(update.at)}</time>
        </p>
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- escaped by renderMarkdown -->
        <div class="update-body">{@html renderMarkdown(update.body)}</div>
      </li>
    {/each}
  </ol>
{/snippet}

<div class="page" data-theme={meta.theme} style:--accent={meta.accentColor ?? '#3561e0'}>
  <header class="masthead">
    <div class="wrap masthead-inner">
      {#if meta.websiteUrl}
        <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
        <a class="brand" href={meta.websiteUrl} rel="noopener noreferrer">
          {#if meta.logoUrl}<img src={meta.logoUrl} alt={meta.title} />{:else}{meta.title}{/if}
        </a>
      {:else}
        <span class="brand">
          {#if meta.logoUrl}<img src={meta.logoUrl} alt={meta.title} />{:else}{meta.title}{/if}
        </span>
      {/if}
      <!-- Relative on purpose: the page is served at a host root and under /s/{slug}. -->
      <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
      <a class="button" href="feed.xml">
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3 3.5a9.5 9.5 0 0 1 9.5 9.5M3 7.5A5.5 5.5 0 0 1 8.5 13" />
          <circle cx="3.75" cy="12.25" r="1.1" />
        </svg>
        Subscribe to updates
      </a>
    </div>
  </header>

  <main class="wrap">
    <section class="hero" data-status={headline.status}>
      <span class="hero-mark"><StatusIcon status={headline.status} size={30} /></span>
      <div>
        <h1>{headline.title}</h1>
        <p>{headline.detail}</p>
      </div>
    </section>

    {#each activePosts as post (post.key)}
      <article
        class="notice"
        data-impact={post.kind === 'maintenance' ? 'maintenance' : post.impact}
      >
        <h2>{post.title}</h2>
        {#if post.components.length > 0}
          <p class="notice-affects">Affects {post.components.join(', ')}</p>
        {/if}
        {@render postUpdates(post)}
      </article>
    {/each}

    {#if upcomingPosts.length > 0}
      <section class="block" aria-labelledby="upcoming">
        <h2 id="upcoming" class="block-title">Scheduled maintenance</h2>
        {#each upcomingPosts as post (post.key)}
          <article class="notice" data-impact="maintenance">
            <h3>{post.title}</h3>
            <p class="notice-affects">
              {formatTime(post.startsAt!)} to {formatTime(post.endsAt!)}{post.components.length > 0
                ? `. Affects ${post.components.join(', ')}`
                : ''}
            </p>
            {@render postUpdates(post)}
          </article>
        {/each}
      </section>
    {/if}

    {#if page.components.length > 0}
      <section class="block" aria-labelledby="system-status">
        <div class="block-head">
          <h2 id="system-status" class="block-title">System status</h2>
          <span class="block-meta">{rangeLabel(page.components[0]!)}</span>
        </div>
        <div class="panel">
          {#each sections as section (section.kind === 'group' ? `group:${section.name}` : section.component.key)}
            {#if section.kind === 'single'}
              {@render componentRow(section.component, false)}
            {:else}
              {@const status = groupStatus(section.components)}
              <details class="group" open={status !== 'operational'}>
                <summary class="row-head">
                  <span class="row-name">
                    <svg class="chevron" viewBox="0 0 16 16" aria-hidden="true"
                      ><path d="m6 4 4 4-4 4" /></svg
                    >
                    {section.name}
                    <span class="count">{section.components.length}</span>
                  </span>
                  <span class="row-status" data-status={status}>
                    {statusLabels[status]}
                    <StatusIcon {status} />
                  </span>
                </summary>
                {#each section.components as component (component.key)}
                  {@render componentRow(component, true)}
                {/each}
              </details>
            {/if}
          {/each}
        </div>
        <ul class="legend" aria-label="Legend">
          {#each legend as status (status)}
            <li><span class="swatch" data-status={status}></span>{statusLabels[status]}</li>
          {/each}
          <li><span class="swatch" data-status="empty"></span>No data</li>
        </ul>
      </section>
    {/if}

    <section class="block" aria-labelledby="history">
      <h2 id="history" class="block-title">Past incidents</h2>
      {#each historyDays as day (day.date)}
        <div class="day">
          <h3 class="day-title">{formatDay(day.date, true)}</h3>
          {#if day.posts.length === 0}
            <p class="day-empty">No incidents reported.</p>
          {:else}
            {#each day.posts as post (post.key)}
              <article
                class="past"
                data-impact={post.kind === 'maintenance' ? 'maintenance' : post.impact}
              >
                <h4>{post.title}</h4>
                {@render postUpdates(post)}
              </article>
            {/each}
          {/if}
        </div>
      {/each}
    </section>
  </main>

  <footer class="wrap">
    <div class="footer">
      <span>Updated {formatTime(page.snapshot.generatedAt)}. This page refreshes every minute.</span
      >
      <span class="footer-links">
        <!-- eslint-disable svelte/no-navigation-without-resolve -->
        <a href="feed.xml">Atom feed</a>
        <a href="api/v1/status.json">JSON API</a>
        <a href="https://orvo.sh" rel="noopener">Powered by Orvo</a>
        <!-- eslint-enable svelte/no-navigation-without-resolve -->
      </span>
    </div>
  </footer>
</div>

<style>
  :global(html),
  :global(body) {
    margin: 0;
  }
  :global(*, *::before, *::after) {
    box-sizing: border-box;
  }

  .page {
    --paper: #fcfcfd;
    --surface: #ffffff;
    --ink: #161c2a;
    --muted: #677084;
    --rule: #e7e9ee;
    --rule-strong: #d6dae2;
    --operational: #1a9a55;
    --degraded: #d29b06;
    --partial_outage: #e5720f;
    --major_outage: #d93838;
    --maintenance: #3561e0;
    --unknown: #8b93a5;
    --empty: #e4e7ed;
    --tip-bg: #161c2a;
    --tip-ink: #f3f5f9;
    /* Darker shades for text, so every status reads at 4.5:1 or better on white. */
    --operational-text: #137a43;
    --degraded-text: #8a6500;
    --partial_outage-text: #b2530a;
    --major_outage-text: #be2a2a;
    --maintenance-text: #2a52c4;
    color-scheme: light;
    min-height: 100vh;
    background: var(--paper);
    color: var(--ink);
    font-family:
      'Geist Variable',
      ui-sans-serif,
      system-ui,
      -apple-system,
      'Segoe UI',
      sans-serif;
    font-size: 15px;
    line-height: 1.55;
    -webkit-font-smoothing: antialiased;
  }
  .page[data-theme='dark'] {
    --paper: #14161c;
    --surface: #1a1d24;
    --ink: #e9ecf2;
    --muted: #9aa2b3;
    --rule: #272b34;
    --rule-strong: #343945;
    --unknown: #6f7789;
    --empty: #2b303a;
    --tip-bg: #f3f5f9;
    --tip-ink: #161c2a;
    --operational-text: #3cc47a;
    --degraded-text: #e8b931;
    --partial_outage-text: #f2914a;
    --major_outage-text: #f06a6a;
    --maintenance-text: #7896f0;
    color-scheme: dark;
  }
  @media (prefers-color-scheme: dark) {
    .page[data-theme='auto'] {
      --paper: #14161c;
      --surface: #1a1d24;
      --ink: #e9ecf2;
      --muted: #9aa2b3;
      --rule: #272b34;
      --rule-strong: #343945;
      --unknown: #6f7789;
      --empty: #2b303a;
      --tip-bg: #f3f5f9;
      --tip-ink: #161c2a;
      --operational-text: #3cc47a;
      --degraded-text: #e8b931;
      --partial_outage-text: #f2914a;
      --major_outage-text: #f06a6a;
      --maintenance-text: #7896f0;
      color-scheme: dark;
    }
  }

  .wrap {
    width: 100%;
    max-width: 760px;
    margin: 0 auto;
    padding: 0 24px;
  }
  a {
    color: inherit;
  }
  a:focus-visible,
  summary:focus-visible,
  .hint:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
    border-radius: 4px;
  }

  /* Masthead */
  .masthead {
    border-bottom: 1px solid var(--rule);
  }
  .masthead-inner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    min-height: 68px;
  }
  .brand {
    display: inline-flex;
    align-items: center;
    font-size: 17px;
    font-weight: 600;
    letter-spacing: -0.015em;
    text-decoration: none;
  }
  .brand img {
    display: block;
    max-height: 28px;
    max-width: 200px;
  }
  .button {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    height: 34px;
    padding: 0 12px;
    border: 1px solid var(--rule-strong);
    border-radius: 7px;
    background: var(--surface);
    font-size: 13.5px;
    font-weight: 500;
    text-decoration: none;
    white-space: nowrap;
  }
  .button:hover {
    border-color: var(--muted);
  }
  .button svg {
    width: 14px;
    height: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linecap: round;
  }
  .button svg circle {
    fill: currentColor;
    stroke: none;
  }

  /* Hero */
  .hero {
    --tone: var(--operational);
    display: flex;
    align-items: flex-start;
    gap: 16px;
    padding: 56px 0 8px;
  }
  .hero[data-status='degraded'] {
    --tone: var(--degraded);
  }
  .hero[data-status='partial_outage'] {
    --tone: var(--partial_outage);
  }
  .hero[data-status='major_outage'] {
    --tone: var(--major_outage);
  }
  .hero[data-status='maintenance'] {
    --tone: var(--maintenance);
  }
  .hero[data-status='unknown'] {
    --tone: var(--unknown);
  }
  .hero-mark {
    flex: none;
    padding-top: 3px;
    color: var(--tone);
  }
  .hero h1 {
    margin: 0;
    font-size: 32px;
    line-height: 1.15;
    font-weight: 600;
    letter-spacing: -0.03em;
    text-wrap: balance;
  }
  .hero p {
    max-width: 58ch;
    margin: 8px 0 0;
    color: var(--muted);
  }

  /* Active and scheduled notices */
  .notice {
    --tone: var(--degraded);
    margin: 32px 0 0;
    padding: 18px 20px 6px;
    border: 1px solid var(--rule);
    border-top: 3px solid var(--tone);
    border-radius: 10px;
    background: var(--surface);
  }
  .block .notice {
    margin-top: 0;
  }
  .block .notice + .notice {
    margin-top: 12px;
  }
  .notice[data-impact='major'] {
    --tone: var(--partial_outage);
  }
  .notice[data-impact='critical'] {
    --tone: var(--major_outage);
  }
  .notice[data-impact='maintenance'] {
    --tone: var(--maintenance);
  }
  .notice[data-impact='none'] {
    --tone: var(--unknown);
  }
  .notice h2,
  .notice h3 {
    margin: 0;
    font-size: 17px;
    font-weight: 600;
    letter-spacing: -0.015em;
  }
  .notice-affects {
    margin: 4px 0 0;
    color: var(--muted);
    font-size: 13.5px;
  }

  /* Update timeline */
  .updates {
    margin: 12px 0 0;
    padding: 0;
    list-style: none;
  }
  .updates li {
    position: relative;
    margin-left: 4px;
    padding: 0 0 14px 18px;
    border-left: 1px solid var(--rule-strong);
  }
  .updates li:last-child {
    border-left-color: transparent;
  }
  .updates li::before {
    content: '';
    position: absolute;
    top: 7px;
    left: -4.5px;
    width: 8px;
    height: 8px;
    border: 1.5px solid var(--rule-strong);
    border-radius: 50%;
    background: var(--surface);
  }
  .updates li:first-child::before {
    border-color: var(--tone, var(--muted));
    background: var(--tone, var(--muted));
  }
  .update-meta {
    margin: 0;
    font-size: 13.5px;
  }
  .update-meta time {
    margin-left: 6px;
    color: var(--muted);
  }
  .update-body :global(p) {
    margin: 2px 0 0;
  }
  .update-body :global(a) {
    color: var(--accent);
  }
  .update-body :global(code) {
    padding: 1px 5px;
    border-radius: 4px;
    background: var(--empty);
    font-size: 0.9em;
  }

  /* Blocks */
  .block {
    margin: 48px 0 0;
  }
  .block-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
  }
  .block-title {
    margin: 0 0 12px;
    font-size: 15px;
    font-weight: 600;
    letter-spacing: -0.01em;
  }
  .block-meta {
    color: var(--muted);
    font-size: 13px;
  }

  /* System status panel */
  .panel {
    border: 1px solid var(--rule);
    border-radius: 12px;
    background: var(--surface);
  }
  .panel > * + * {
    border-top: 1px solid var(--rule);
  }
  .row {
    padding: 18px 20px;
  }
  .row.nested {
    padding-left: 44px;
    border-top: 1px solid var(--rule);
  }
  .row-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .row-name {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    font-weight: 500;
  }
  .row-status {
    --tone: var(--operational-text);
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--tone);
    font-size: 13.5px;
    font-weight: 500;
    white-space: nowrap;
  }
  .row-status[data-status='degraded'] {
    --tone: var(--degraded-text);
  }
  .row-status[data-status='partial_outage'] {
    --tone: var(--partial_outage-text);
  }
  .row-status[data-status='major_outage'] {
    --tone: var(--major_outage-text);
  }
  .row-status[data-status='maintenance'] {
    --tone: var(--maintenance-text);
  }
  .row-status[data-status='unknown'] {
    --tone: var(--muted);
  }

  .group > summary {
    padding: 18px 20px;
    cursor: pointer;
    list-style: none;
  }
  .group > summary::-webkit-details-marker {
    display: none;
  }
  .chevron {
    width: 14px;
    height: 14px;
    fill: none;
    stroke: var(--muted);
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
    transition: transform 0.15s ease;
  }
  .group[open] .chevron {
    transform: rotate(90deg);
  }
  .count {
    color: var(--muted);
    font-size: 13px;
    font-weight: 400;
  }

  .hint {
    position: relative;
    display: inline-flex;
    padding: 0;
    border: 0;
    background: none;
    color: var(--muted);
    font: inherit;
    cursor: help;
  }
  .hint svg {
    width: 15px;
    height: 15px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.4;
    stroke-linecap: round;
  }

  /* Uptime bars */
  .bars {
    display: flex;
    gap: 2px;
    height: 34px;
    margin-top: 12px;
  }
  .bar {
    --tone: var(--operational);
    position: relative;
    flex: 1 1 0;
    min-width: 0;
    border-radius: 2px;
    background: var(--tone);
  }
  .bar[data-status='degraded'] {
    --tone: var(--degraded);
  }
  .bar[data-status='partial_outage'] {
    --tone: var(--partial_outage);
  }
  .bar[data-status='major_outage'] {
    --tone: var(--major_outage);
  }
  .bar[data-status='maintenance'] {
    --tone: var(--maintenance);
  }
  .bar[data-status='unknown'],
  .bar[data-status='empty'] {
    --tone: var(--empty);
  }
  .bar:hover {
    filter: brightness(0.86);
  }

  .tip {
    position: absolute;
    z-index: 10;
    bottom: calc(100% + 8px);
    left: 50%;
    display: none;
    flex-direction: column;
    gap: 2px;
    width: max-content;
    max-width: 240px;
    padding: 8px 10px;
    border-radius: 8px;
    background: var(--tip-bg);
    color: var(--tip-ink);
    font-size: 12.5px;
    font-weight: 400;
    line-height: 1.4;
    white-space: normal;
    box-shadow: 0 6px 20px rgb(15 20 30 / 0.18);
    transform: translateX(-50%);
    pointer-events: none;
  }
  .bar[data-edge='start'] .tip {
    left: 0;
    transform: none;
  }
  .bar[data-edge='end'] .tip {
    right: 0;
    left: auto;
    transform: none;
  }
  .bar:hover .tip,
  .hint:hover .tip,
  .hint:focus .tip {
    display: flex;
  }
  .tip-row {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }
  .tip-row :global(svg) {
    color: var(--tone);
  }
  .tip-muted {
    opacity: 0.7;
  }

  .bars-axis {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-top: 8px;
    color: var(--muted);
    font-size: 12.5px;
    font-variant-numeric: tabular-nums;
  }
  .axis-narrow {
    display: none;
  }
  .axis-rule {
    flex: 1;
    height: 1px;
    background: var(--rule);
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 16px;
    margin: 12px 0 0;
    padding: 0;
    color: var(--muted);
    font-size: 12.5px;
    list-style: none;
  }
  .legend li {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .swatch {
    width: 10px;
    height: 10px;
    border-radius: 2px;
    background: var(--operational);
  }
  .swatch[data-status='degraded'] {
    background: var(--degraded);
  }
  .swatch[data-status='partial_outage'] {
    background: var(--partial_outage);
  }
  .swatch[data-status='major_outage'] {
    background: var(--major_outage);
  }
  .swatch[data-status='maintenance'] {
    background: var(--maintenance);
  }
  .swatch[data-status='empty'] {
    background: var(--empty);
  }

  /* History */
  .day {
    padding: 16px 0;
    border-top: 1px solid var(--rule);
  }
  .day-title {
    margin: 0 0 4px;
    font-size: 14px;
    font-weight: 600;
  }
  .day-empty {
    margin: 0;
    color: var(--muted);
    font-size: 14px;
  }
  .past {
    --tone: var(--degraded);
    --tone-text: var(--degraded-text);
    margin: 10px 0 0;
  }
  .past[data-impact='major'] {
    --tone: var(--partial_outage);
    --tone-text: var(--partial_outage-text);
  }
  .past[data-impact='critical'] {
    --tone: var(--major_outage);
    --tone-text: var(--major_outage-text);
  }
  .past[data-impact='maintenance'] {
    --tone: var(--maintenance);
    --tone-text: var(--maintenance-text);
  }
  .past[data-impact='none'] {
    --tone: var(--unknown);
    --tone-text: var(--muted);
  }
  .past h4 {
    margin: 0;
    color: var(--tone-text, var(--tone));
    font-size: 15px;
    font-weight: 600;
  }
  .past .updates {
    margin-top: 8px;
  }

  /* Footer */
  .footer {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 8px 24px;
    margin-top: 32px;
    padding-top: 20px;
    padding-bottom: 40px;
    border-top: 1px solid var(--rule);
    color: var(--muted);
    font-size: 13px;
  }
  .footer-links {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 16px;
  }
  .footer-links a {
    text-decoration: none;
  }
  .footer-links a:hover {
    color: var(--ink);
  }

  @media (max-width: 560px) {
    .wrap {
      padding: 0 16px;
    }
    .hero {
      padding-top: 36px;
    }
    .hero h1 {
      font-size: 26px;
    }
    .row,
    .group > summary {
      padding: 16px;
    }
    .row.nested {
      padding-left: 16px;
    }
    .bars {
      height: 30px;
    }
    /* Ninety bars don't fit a phone: show the last thirty days, as other status pages do. */
    .bar[data-older] {
      display: none;
    }
    .axis-wide,
    .block-meta {
      display: none;
    }
    .axis-narrow {
      display: inline;
    }
    .button {
      padding: 0 10px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .chevron {
      transition: none;
    }
  }
</style>
