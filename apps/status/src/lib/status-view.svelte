<script lang="ts">
  import type { ComponentStatus } from '@repo/uptime-core';

  import { overallLabels, postStatusLabels, statusLabels } from './labels';
  import { renderMarkdown } from './markdown';
  import type { LoadedPage } from './server/page';

  let { page }: { page: LoadedPage } = $props();

  const meta = $derived(page.snapshot.page);
  const now = Date.now();

  const groups = $derived.by(() => {
    const ordered: { name: string | null; components: LoadedPage['components'] }[] = [];
    for (const component of page.components) {
      const group = ordered.find((item) => item.name === component.group);
      if (group) group.components.push(component);
      else ordered.push({ name: component.group, components: [component] });
    }
    return ordered;
  });

  const openPosts = $derived(
    page.snapshot.posts.filter(
      (post) =>
        post.resolvedAt === null &&
        post.status !== 'completed' &&
        (post.kind === 'incident' || !post.endsAt || Date.parse(post.endsAt) > now)
    )
  );
  const pastPosts = $derived(page.snapshot.posts.filter((post) => !openPosts.includes(post)));

  const dayStatus = (
    day: LoadedPage['components'][number]['days'][number]
  ): ComponentStatus | 'empty' => {
    if (day.status && day.status !== 'operational') return day.status;
    if (day.uptime === null) return day.status ?? 'empty';
    if (day.uptime >= 99.9) return 'operational';
    if (day.uptime >= 99) return 'degraded';
    if (day.uptime >= 95) return 'partial_outage';
    return 'major_outage';
  };

  const formatDate = (value: string, withTime = true) =>
    new Intl.DateTimeFormat('en', {
      month: 'short',
      day: 'numeric',
      ...(withTime
        ? { hour: '2-digit', minute: '2-digit', timeZone: 'UTC', timeZoneName: 'short' }
        : { timeZone: 'UTC' })
    }).format(new Date(value));
</script>

<svelte:head>
  <title>{meta.title}</title>
  <meta name="description" content={meta.description ?? `Current status of ${meta.title}`} />
  <meta http-equiv="refresh" content="60" />
  <link
    rel="alternate"
    type="application/atom+xml"
    title={`${meta.title} updates`}
    href="feed.xml"
  />
</svelte:head>

<div class="page" data-theme={meta.theme} style:--accent={meta.accentColor ?? '#2563eb'}>
  <main>
    <header>
      {#if meta.logoUrl}
        <img src={meta.logoUrl} alt={meta.title} class="logo" />
      {:else}
        <h1>{meta.title}</h1>
      {/if}
      {#if meta.websiteUrl}
        <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
        <a href={meta.websiteUrl} rel="noopener noreferrer" class="site-link">Visit website →</a>
      {/if}
    </header>
    {#if meta.description}<p class="description">{meta.description}</p>{/if}

    {#if page.delayed}
      <section class="banner unknown" role="status">
        <strong>Status data is delayed.</strong>
        <span>
          We can't confirm current status right now{page.delayedSince
            ? ` (last confirmed ${formatDate(page.delayedSince)})`
            : ''}. Monitored services are shown as unknown until updates resume.
        </span>
      </section>
    {:else}
      <section class="banner {page.overall}" role="status">
        <strong>{overallLabels[page.overall]}</strong>
      </section>
    {/if}

    {#each openPosts as post (post.key)}
      <article class="post open {post.kind === 'maintenance' ? 'maintenance' : post.impact}">
        <h2>{post.title}</h2>
        {#if post.kind === 'maintenance' && post.startsAt && post.endsAt}
          <p class="when">Scheduled {formatDate(post.startsAt)} – {formatDate(post.endsAt)}</p>
        {/if}
        {#if post.components.length > 0}<p class="affects">
            Affects {post.components.join(', ')}
          </p>{/if}
        {#each post.updates as update (update.at)}
          <div class="update">
            <span class="update-status">{postStatusLabels[update.status]}</span>
            <!-- eslint-disable-next-line svelte/no-at-html-tags -- escaped by renderMarkdown -->
            <div class="body">{@html renderMarkdown(update.body)}</div>
            <time datetime={update.at}>{formatDate(update.at)}</time>
          </div>
        {/each}
      </article>
    {/each}

    {#if page.components.length > 0}
      <section class="components">
        {#each groups as group (group.name ?? '')}
          {#if group.name}<h3 class="group">{group.name}</h3>{/if}
          {#each group.components as component (component.key)}
            <div class="component">
              <div class="component-head">
                <span class="name" title={component.description ?? undefined}>{component.name}</span
                >
                {#if component.uptime !== null}
                  <span class="uptime">{component.uptime.toFixed(2)}% uptime</span>
                {/if}
                <span class="state {component.status}">{statusLabels[component.status]}</span>
              </div>
              {#if component.days.length > 0}
                <div class="bars" aria-hidden="true">
                  {#each component.days as day (day.date)}
                    <span
                      class="bar {dayStatus(day)}"
                      title={`${formatDate(day.date, false)}: ${day.uptime === null ? 'no data' : `${day.uptime}%`}`}
                    ></span>
                  {/each}
                </div>
                <div class="bars-legend">
                  <span>{component.days.length} days ago</span><span>Today</span>
                </div>
              {/if}
            </div>
          {/each}
        {/each}
      </section>
    {/if}

    {#if pastPosts.length > 0}
      <section class="history">
        <h2>Past incidents and maintenance</h2>
        {#each pastPosts as post (post.key)}
          <article class="post">
            <h3>{post.title}</h3>
            {#each post.updates as update (update.at)}
              <div class="update">
                <span class="update-status">{postStatusLabels[update.status]}</span>
                <!-- eslint-disable-next-line svelte/no-at-html-tags -- escaped by renderMarkdown -->
                <div class="body">{@html renderMarkdown(update.body)}</div>
                <time datetime={update.at}>{formatDate(update.at)}</time>
              </div>
            {/each}
          </article>
        {/each}
      </section>
    {/if}

    <footer>
      <span>Updated {formatDate(page.snapshot.generatedAt)}</span>
      <!-- Relative on purpose: the same page is served at a host root and under /s/{slug}. -->
      <!-- eslint-disable svelte/no-navigation-without-resolve -->
      <span><a href="feed.xml">Subscribe</a> · <a href="api/v1/status.json">API</a></span>
      <!-- eslint-enable svelte/no-navigation-without-resolve -->
      <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
      <span>Powered by <a href="https://orvo.sh" rel="noopener">Orvo</a></span>
    </footer>
  </main>
</div>

<style>
  :global(html),
  :global(body) {
    margin: 0;
  }
  .page {
    --bg: #fafafa;
    --card: #ffffff;
    --fg: #18181b;
    --muted: #71717a;
    --border: #e4e4e7;
    --operational: #16a34a;
    --degraded: #ca8a04;
    --partial_outage: #ea580c;
    --major_outage: #dc2626;
    --maintenance: #2563eb;
    --unknown: #a1a1aa;
    --empty: #e4e4e7;
    min-height: 100vh;
    background: var(--bg);
    color: var(--fg);
    font:
      15px/1.55 ui-sans-serif,
      system-ui,
      -apple-system,
      'Segoe UI',
      sans-serif;
  }
  .page[data-theme='dark'] {
    --bg: #09090b;
    --card: #18181b;
    --fg: #fafafa;
    --muted: #a1a1aa;
    --border: #27272a;
    --empty: #27272a;
    --unknown: #52525b;
  }
  @media (prefers-color-scheme: dark) {
    .page[data-theme='auto'] {
      --bg: #09090b;
      --card: #18181b;
      --fg: #fafafa;
      --muted: #a1a1aa;
      --border: #27272a;
      --empty: #27272a;
      --unknown: #52525b;
    }
  }
  main {
    max-width: 760px;
    margin: 0 auto;
    padding: 48px 20px 32px;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 8px;
  }
  h1 {
    font-size: 24px;
    margin: 0;
  }
  .logo {
    max-height: 40px;
    max-width: 240px;
  }
  .site-link,
  footer a {
    color: var(--accent);
    text-decoration: none;
  }
  .description {
    color: var(--muted);
    margin: 0 0 24px;
  }
  .banner {
    border-radius: 10px;
    padding: 16px 20px;
    margin: 24px 0;
    color: #fff;
    background: var(--operational);
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .banner strong {
    font-size: 17px;
  }
  .banner.degraded {
    background: var(--degraded);
  }
  .banner.partial_outage {
    background: var(--partial_outage);
  }
  .banner.major_outage {
    background: var(--major_outage);
  }
  .banner.maintenance {
    background: var(--maintenance);
  }
  .banner.unknown {
    background: #52525b;
  }
  .post {
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 16px 20px;
    margin: 16px 0;
  }
  .post.open {
    border-left: 4px solid var(--degraded);
  }
  .post.open.major {
    border-left-color: var(--partial_outage);
  }
  .post.open.critical {
    border-left-color: var(--major_outage);
  }
  .post.open.maintenance {
    border-left-color: var(--maintenance);
  }
  .post h2,
  .post h3 {
    font-size: 16px;
    margin: 0 0 6px;
  }
  .when,
  .affects {
    color: var(--muted);
    font-size: 13px;
    margin: 0 0 8px;
  }
  .update {
    border-top: 1px solid var(--border);
    padding-top: 10px;
    margin-top: 10px;
  }
  .update-status {
    font-weight: 600;
    font-size: 13px;
  }
  .body :global(p) {
    margin: 4px 0;
  }
  .body :global(code) {
    font-size: 13px;
    background: var(--empty);
    padding: 1px 4px;
    border-radius: 4px;
  }
  .body :global(a) {
    color: var(--accent);
  }
  time {
    color: var(--muted);
    font-size: 12px;
  }
  .components {
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 4px 20px;
    margin: 24px 0;
  }
  .group {
    font-size: 13px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
    margin: 16px 0 0;
  }
  .component {
    padding: 14px 0;
    border-bottom: 1px solid var(--border);
  }
  .component:last-child {
    border-bottom: 0;
  }
  .component-head {
    display: flex;
    align-items: baseline;
    gap: 12px;
  }
  .name {
    font-weight: 600;
  }
  .uptime {
    color: var(--muted);
    font-size: 13px;
  }
  .state {
    margin-left: auto;
    font-size: 13px;
    font-weight: 500;
    color: var(--operational);
  }
  .state.degraded {
    color: var(--degraded);
  }
  .state.partial_outage {
    color: var(--partial_outage);
  }
  .state.major_outage {
    color: var(--major_outage);
  }
  .state.maintenance {
    color: var(--maintenance);
  }
  .state.unknown {
    color: var(--muted);
  }
  .bars {
    display: flex;
    gap: 2px;
    height: 28px;
    margin-top: 10px;
  }
  .bar {
    flex: 1;
    border-radius: 2px;
    background: var(--operational);
  }
  .bar.degraded {
    background: var(--degraded);
  }
  .bar.partial_outage {
    background: var(--partial_outage);
  }
  .bar.major_outage {
    background: var(--major_outage);
  }
  .bar.maintenance {
    background: var(--maintenance);
  }
  .bar.unknown,
  .bar.empty {
    background: var(--empty);
  }
  .bars-legend {
    display: flex;
    justify-content: space-between;
    color: var(--muted);
    font-size: 12px;
    margin-top: 4px;
  }
  .history h2 {
    font-size: 18px;
    margin: 32px 0 8px;
  }
  footer {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 8px;
    color: var(--muted);
    font-size: 13px;
    margin-top: 32px;
  }
</style>
