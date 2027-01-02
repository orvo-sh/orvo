<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { Button } from '@repo/components/ui/button';
  import { IconX, IconRotateClockwise } from '@tabler/icons-svelte';
  import { afterNavigate, goto } from './stubs/app-navigation';
  import { page, DEFAULT_PATH } from './stubs/app-state.svelte';

  const key = 'orvo-demo-incident-v1';
  const traceId = '8f3a9c2e7b104d65a1f092bc4e836d70';
  const release = '/a/app_orvo/deployments/dep_v2_14_3';
  const trace = `/a/app_orvo/traces/${traceId}`;
  const read = () => {
    try {
      return JSON.parse(sessionStorage.getItem(key) ?? '{}');
    } catch {
      return {};
    }
  };
  const stored = read();
  let expanded = $state(stored.expanded !== false);
  let started = $state(Boolean(stored.started));
  let evidence = $state<string[]>(
    Array.isArray(stored.evidence)
      ? stored.evidence.filter((v: string) => ['release', 'pool', 'log'].includes(v))
      : []
  );
  let saved = $state(
    typeof stored.saved === 'string' && stored.saved.startsWith('/a/app_orvo/')
      ? stored.saved
      : release
  );
  let root: HTMLElement;
  let card = $state<HTMLElement>();
  let anchor = $state<HTMLElement | null>(null);
  let placement = $state({ x: 12, y: 60, arrow: 24, below: true });
  let ring = $state({ x: 0, y: 0, width: 0, height: 0 });
  let positioned = $state(false);
  const href = $derived(page.url.pathname + page.url.search);
  const inCase = $derived(
    page.url.pathname === release ||
      page.url.pathname === trace ||
      (page.url.pathname.endsWith('/logs') &&
        page.url.searchParams.getAll('filter').some((raw) => {
          try {
            const f = JSON.parse(raw);
            return (
              ['trace_id', 'trace.id'].includes(f.attribute) &&
              f.value === traceId &&
              f.operator === 'eq'
            );
          } catch {
            return false;
          }
        }))
  );
  const moment = $derived(
    page.url.pathname === release
      ? 'compare'
      : page.url.pathname === trace || (inCase && page.url.pathname.endsWith('/logs'))
        ? 'inspect'
        : 'orient'
  );
  const complete = $derived(['release', 'pool', 'log'].every((v) => evidence.includes(v)));
  const stage = $derived(
    !inCase
      ? started
        ? 'return'
        : 'start'
      : complete
        ? 'finding'
        : moment === 'compare'
          ? 'compare'
          : page.url.pathname.endsWith('/logs')
            ? page.url.searchParams.get('log') === 'cartlane-003'
              ? 'log'
              : 'logs'
            : page.url.searchParams.get('span') === 'pool'
              ? 'pool'
              : 'trace'
  );
  const title = $derived(
    {
      start: 'Why is checkout failing?',
      return: 'Pick up your investigation',
      compare: 'What changed after v2.14.3?',
      trace: 'Where does this request wait?',
      pool: 'Follow the same request',
      logs: 'What does the timeout say?',
      log: 'One more piece of evidence',
      finding: 'Database connection wait'
    }[stage]
  );
  const copy = $derived(
    {
      start: 'Checkout errors rose after a payments release. Open the marked release to compare.',
      return: 'Your evidence and selected request are saved.',
      compare: evidence.includes('release')
        ? 'Errors rose 0.42% → 2.38%; p95 192 → 418ms. Inspect a failed checkout from this window.'
        : 'Compare errors and latency before and after the release, then inspect a failed checkout.',
      trace: 'Select the longest waiting span in this failed checkout’s waterfall.',
      pool: '1.80s waiting; 20 active connections, 0 idle. Open Correlated logs for this trace.',
      logs: 'This trace ID and request time range are set. Open the payments-service timeout event.',
      log: 'Inspect the release comparison and request span to complete the picture.',
      finding:
        'This request failed waiting for a database connection. The release is correlated; these records do not establish causation.'
    }[stage]
  );
  const observe = (fact: string) => {
    if (!evidence.includes(fact)) evidence = [...evidence, fact];
  };

  $effect(() => {
    if (inCase) {
      saved = href;
      started = true;
    }
    try {
      sessionStorage.setItem(key, JSON.stringify({ expanded, started, evidence, saved }));
    } catch {
      /* Storage is optional. */
    }
  });

  const navigate = async (target: string) => {
    started = true;
    expanded = true;
    await goto(target);
  };
  const restart = async () => {
    evidence = [];
    started = false;
    saved = release;
    expanded = true;
    await goto(DEFAULT_PATH, { state: {} });
  };
  const dismiss = () => {
    expanded = false;
    anchor?.focus({ preventScroll: true });
  };

  onMount(() => {
    let previous = '';
    let frame = 0;
    // The representative link lives on the real comparison surface, not in a tour rail.
    const checkout = document.createElement('a');
    checkout.href = trace;
    checkout.textContent = 'Inspect a failed checkout';
    checkout.className = 'demo-checkout-link';
    checkout.dataset.demoCheckout = '';
    checkout.title = 'Recorded checkout after v2.14.3, with matching spans and logs';
    const visible = (selector: string) =>
      [...document.querySelectorAll<HTMLElement>(selector)].find(
        (el) => el.getBoundingClientRect().width > 0 && !el.closest('[inert], [aria-hidden="true"]')
      );
    const update = () => {
      frame = requestAnimationFrame(update);
      const comparison = document.querySelector('section[aria-label="Performance comparison"]');
      if (comparison && checkout.parentElement !== comparison)
        comparison.insertBefore(checkout, comparison.children[1]);
      if (!expanded) {
        positioned = false;
        return;
      }
      const selector =
        stage === 'start'
          ? `a[aria-label^="Inspect deployment"][href*="dep_v2_14_3"]`
          : stage === 'compare'
            ? '[data-demo-checkout]'
            : stage === 'trace'
              ? '[data-span-id="pool"]'
              : stage === 'pool'
                ? '[data-demo-correlated-logs]'
                : stage === 'logs'
                  ? '[data-log-id="cartlane-003"]'
                  : stage === 'finding' && page.url.pathname.endsWith('/logs')
                    ? '[data-testid="log-detail-panel"] a[href*="/traces/"]'
                    : stage === 'finding' && page.url.searchParams.get('span') === 'pool'
                      ? '[data-demo-correlated-logs]'
                      : stage === 'finding' && page.url.pathname === trace
                        ? '[data-span-id="pool"]'
                        : '[data-demo-resume]';
      const target = visible(selector) ?? visible('[data-demo-resume]');
      if (!target || !card) {
        positioned = false;
        return;
      }
      anchor = target;
      // Native mobile detail sheets make outside content inert. Keep the hint in that surface.
      const host = target.closest<HTMLElement>('[data-slot="sheet-content"]') ?? document.body;
      if (root.parentElement !== host) host.appendChild(root);
      const token = stage + href;
      if (previous !== token) {
        previous = token;
        if (
          target.getBoundingClientRect().top < 8 ||
          target.getBoundingClientRect().bottom > innerHeight - 8
        )
          target.scrollIntoView({ block: 'center', behavior: 'instant' });
      }
      const r = target.getBoundingClientRect();
      const w = card.offsetWidth,
        h = card.offsetHeight;
      const below = (stage !== 'compare' && r.bottom + h + 22 < innerHeight) || r.top < h + 22;
      const x = Math.max(12, Math.min(innerWidth - w - 12, r.left + r.width / 2 - w / 2));
      const y = below ? r.bottom + 14 : r.top - h - 14;
      const next = {
        x,
        y: Math.max(12, Math.min(innerHeight - h - 12, y)),
        arrow: Math.max(16, Math.min(w - 16, r.left + r.width / 2 - x)),
        below
      };
      if (JSON.stringify(next) !== JSON.stringify(placement)) placement = next;
      const nextRing = { x: r.left - 3, y: r.top - 3, width: r.width + 6, height: r.height + 6 };
      if (JSON.stringify(nextRing) !== JSON.stringify(ring)) ring = nextRing;
      positioned = r.bottom > 0 && r.top < innerHeight;
    };
    frame = requestAnimationFrame(update);
    return () => {
      cancelAnimationFrame(frame);
      checkout.remove();
      root.remove();
    };
  });

  onMount(() => {
    // Evidence is earned only when its native surface is visible, including sheets.
    const seen = new WeakMap<Element, string>();
    const visibility = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting || entry.intersectionRatio < 0.3) continue;
          const el = entry.target;
          if (el.closest('[inert], [aria-hidden="true"]')) continue;
          if (
            el.matches('section[aria-label="Performance comparison"]') &&
            page.url.pathname === release
          )
            observe('release');
          if (
            el.matches('[data-testid="span-detail-panel"]') &&
            page.url.pathname === trace &&
            page.url.searchParams.get('span') === 'pool'
          )
            observe('pool');
          if (
            el.matches('[data-testid="log-detail-panel"]') &&
            inCase &&
            page.url.searchParams.get('log') === 'cartlane-003'
          )
            observe('log');
        }
      },
      { threshold: [0.3] }
    );
    const scan = () => {
      for (const el of document.querySelectorAll(
        'section[aria-label="Performance comparison"], [data-testid="span-detail-panel"], [data-testid="log-detail-panel"]'
      )) {
        if (seen.get(el) !== href) {
          seen.set(el, href);
          visibility.unobserve(el);
          visibility.observe(el);
        }
      }
    };
    afterNavigate(async () => {
      await tick();
      scan();
    });
    const mutations = new MutationObserver(scan);
    mutations.observe(document.body, { childList: true, subtree: true });
    scan();
    return () => {
      visibility.disconnect();
      mutations.disconnect();
    };
  });
</script>

<button
  class="demo-resume"
  data-demo-resume
  onclick={() => {
    expanded = !expanded;
  }}
  aria-expanded={expanded}
  aria-label="Resume investigation"
>
  {expanded ? 'Investigation' : 'Resume investigation'} · {evidence.length}/3
</button>
<div bind:this={root} class="demo-coach-host">
  {#if expanded}
    <div
      class="demo-target-ring"
      class:visible={positioned}
      style={`left:${ring.x}px;top:${ring.y}px;width:${ring.width}px;height:${ring.height}px`}
    ></div>
    <section
      bind:this={card}
      class="demo-coach"
      class:visible={positioned}
      class:below={placement.below}
      style={`left:${placement.x}px;top:${placement.y}px;--arrow:${placement.arrow}px`}
      aria-label="Investigation hint"
      data-testid="incident-coach"
    >
      <button class="demo-coach-close" onclick={dismiss} aria-label="Dismiss investigation hints"
        ><IconX size={16} /></button
      >
      <h2>{title}</h2>
      <p aria-live="polite">{copy}</p>
      {#if stage === 'return'}<Button size="sm" onclick={() => navigate(saved)}
          >Return to investigation</Button
        >{/if}
      {#if stage === 'start' && anchor?.matches('[data-demo-resume]')}<Button
          size="sm"
          onclick={() => navigate(release)}>Compare the release</Button
        >{/if}
      {#if stage === 'log'}<Button
          size="sm"
          onclick={() => navigate(!evidence.includes('release') ? release : trace)}
          >Continue investigation</Button
        >{/if}
      {#if complete}<details>
          <summary>3 facts observed</summary>
          <ul>
            <li>After v2.14.3: errors 0.42% → 2.38%; p95 192 → 418ms.</li>
            <li>Pool acquire: 1.80s; 20 active connections, 0 idle.</li>
            <li>Same-trace log: connection acquisition timed out after 1800ms.</li>
          </ul>
        </details>{/if}
      <footer>
        <span>{complete ? 'Finding reached' : `${evidence.length}/3 facts observed`}</span><button
          onclick={restart}
          aria-label="Restart investigation"><IconRotateClockwise size={13} />Restart</button
        >
      </footer>
      {#if stage === 'start'}<small>Local sample data · Scout unavailable</small>{/if}
    </section>
  {/if}
</div>
