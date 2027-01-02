<script lang="ts">
  import { useChatState } from '@app/lib/chat/chat-state.svelte';
  import { Button } from '@repo/components/ui/button';
  import * as Dialog from '@repo/components/ui/dialog';
  import { IconRotateClockwise, IconRoute, IconX } from '@tabler/icons-svelte';
  import { onMount, tick, untrack } from 'svelte';
  import { fade, fly } from 'svelte/transition';
  import { FEATURED_TRACE_ID } from '../fixtures/demo-data';
  import { getDemoQuestions } from '../scout/answers';
  import { SETUP_GUIDE_URL, SIGN_UP_URL, TRIAL_TERMS } from '../sign-up';
  import { goto } from '../stubs/app-navigation';
  import { APP_ID, DEFAULT_PATH, page } from '../stubs/app-state.svelte';
  import { dockCard, placeCard, type Box, type Side } from './placement';
  import { tour } from './state.svelte';

  type Step = {
    id: string;
    matches: (url: URL) => boolean;
    target: () => Element | null | undefined;
    title: string;
    body: string;
    action: string;
    next: () => void | Promise<void>;
    sides?: Side[];
  };

  const chat = useChatState();
  const firstQuestion = getDemoQuestions()[0]!;
  const release = `/a/${APP_ID}/deployments/dep_v2_14_3`;
  const trace = `/a/${APP_ID}/traces/${FEATURED_TRACE_ID}`;
  const find = (selector: string) => document.querySelector(selector);

  const askScout = async () => {
    chat.composerDraft = firstQuestion;
    await tick();
    find('[data-testid="chat-composer"] [aria-label="Send message"]')?.dispatchEvent(
      new MouseEvent('click', { bubbles: true })
    );
  };

  // The last answer, once it has finished and if it points at the release.
  const releaseLink = () => {
    if (chat.activeSession?.client.status !== 'ready') return null;
    const answer = [...document.querySelectorAll('[data-chat-message]')].at(-1);
    return [...(answer?.querySelectorAll('button') ?? [])].find((button) =>
      button.textContent?.includes('v2.14.3')
    );
  };

  const spanAttributes = () =>
    [...document.querySelectorAll('[data-testid="span-detail-panel"] section')].find((section) =>
      section.textContent?.includes('db.pool.active')
    );

  const steps: Step[] = [
    {
      id: 'ask',
      matches: (url) => url.pathname === DEFAULT_PATH,
      target: () =>
        chat.composerDraft.trim()
          ? find('[data-testid="chat-composer"]')
          : find('[data-testid="chat-suggested-prompts"] button'),
      title: 'Start with a question',
      body: 'Scout has seen the open incident and suggests what to ask first.',
      action: 'Ask Scout',
      next: askScout,
      sides: ['bottom']
    },
    {
      id: 'answer',
      matches: (url) => url.pathname.startsWith(`/a/${APP_ID}/chat/`),
      target: () => releaseLink()?.closest('[data-chat-message]'),
      title: 'An answer you can check',
      body: 'Scout read the incident, the release and a failed request. Each link opens the evidence.',
      action: 'Open the release',
      next: () => releaseLink()?.click()
    },
    {
      id: 'compare',
      matches: (url) => url.pathname === release,
      target: () => find('section[aria-label="Performance comparison"]'),
      title: 'Before and after the release',
      body: 'Errors went from 0.42% to 2.38% and p95 latency more than doubled, while traffic held steady.',
      action: 'Open a failed checkout',
      next: () => goto(trace)
    },
    {
      id: 'trace',
      matches: (url) => url.pathname === trace && url.searchParams.get('span') !== 'pool',
      target: () => find('[data-span-id="pool"]'),
      title: "Here's the wait",
      body: 'This checkout took 1.84 seconds. It spent 1.80 of them queueing for a database connection.',
      action: 'Look inside',
      next: () => {
        // Phones show span details in a sheet that would cover the tour.
        if (isPhone) return tour.finish();
        (find('[data-span-id="pool"]') as HTMLElement | null)?.click();
      },
      sides: ['bottom', 'top']
    },
    {
      id: 'span',
      matches: (url) => url.pathname === trace && url.searchParams.get('span') === 'pool',
      target: () => (isPhone ? null : spanAttributes()),
      title: 'No connections left',
      body: "The pool had 20 connections active and 0 idle. That's what checkout was waiting for.",
      action: 'Finish',
      next: () => tour.finish(),
      sides: ['left']
    }
  ];

  let isPhone = $state(false);
  let reducedMotion = false;
  let card = $state<HTMLElement>();
  let action = $state<HTMLElement | null>(null);
  let spotlight = $state<Box | null>(null);
  let cardAt = $state({ x: 0, y: 0 });

  const index = $derived(steps.findIndex((step) => step.matches(page.url)));
  const step = $derived(steps[index]);
  const shown = $derived(tour.status === 'active' && !!step && !!spotlight);
  /** What the card shows. Follows the spotlight, so a card fading out keeps its own text. */
  let cardIndex = $state(0);
  const cardStep = $derived(steps[cardIndex]!);
  const stepCount = $derived(isPhone ? steps.length - 1 : steps.length);

  // Set when a click outside the spotlight paused the tour. If that click
  // leads to the next step anyway, the tour picks up again by itself.
  let pausedByClick = false;

  $effect(() => {
    const at = index;
    const href = page.url.pathname + page.url.search;
    untrack(() => {
      if (at < 0) {
        if (tour.status === 'active') tour.pause();
        return;
      }
      if (tour.status === 'paused' && pausedByClick && at >= tour.visited.length) tour.activate();
      if (tour.status !== 'active') return;
      pausedByClick = false;
      tour.visit(at, href);
      // The conversation has done its part; give the waterfall the room.
      if (steps[at]!.id === 'trace') chat.closeRail();
    });
  });

  // On phones Scout opens as a sheet over the page the tour is pointing at.
  $effect(() => {
    if (isPhone && tour.status === 'active' && chat.railOpen) chat.closeRail();
  });

  const reached = $derived(Math.min(stepCount, Math.max(1, tour.visited.length)));
  const onChatPage = $derived(page.url.pathname.startsWith(`/a/${APP_ID}/chat/`));
  /** How much of the right edge an open Scout or details panel takes up. */
  let panelWidth = $state(0);

  const start = () => {
    chat.composerDraft = '';
    return tour.start();
  };
  const back = async () => {
    const previous = tour.visited[index - 1];
    if (previous) await goto(previous);
  };
  const pause = () => {
    pausedByClick = false;
    tour.pause();
  };

  // Move focus with the tour, without taking it from someone who is typing.
  $effect(() => {
    if (!shown || !step) return;
    untrack(() => {
      if (!document.activeElement?.matches('input, textarea'))
        action?.focus({ preventScroll: true });
    });
  });

  const PADDING = 6;
  const DURATION = 360;
  const ease = (t: number) => 1 - (1 - t) ** 4;
  const mix = (from: number, to: number, t: number) => from + (to - from) * t;

  const isUsable = (element: Element) => {
    const rect = element.getBoundingClientRect();
    const sheet = find('[data-slot="sheet-content"][data-state="open"]');
    if (sheet && !sheet.contains(element)) return false;
    return rect.width > 0 && rect.height > 0 && !element.closest('[inert], [aria-hidden="true"]');
  };

  /** The part of the target its scroll containers let through. */
  const visibleBox = (element: Element): Box | null => {
    const rect = element.getBoundingClientRect();
    let left = rect.left - PADDING;
    let top = rect.top - PADDING;
    let right = rect.right + PADDING;
    let bottom = rect.bottom + PADDING;
    for (
      let parent = element.parentElement;
      parent && parent !== document.body;
      parent = parent.parentElement
    ) {
      if (getComputedStyle(parent).overflowY === 'visible') continue;
      const clip = parent.getBoundingClientRect();
      left = Math.max(left, clip.left);
      top = Math.max(top, clip.top);
      right = Math.min(right, clip.right);
      bottom = Math.min(bottom, clip.bottom);
    }
    left = Math.max(left, 2);
    top = Math.max(top, 2);
    right = Math.min(right, innerWidth - 2);
    bottom = Math.min(bottom, innerHeight - 2);
    if (right - left < 8 || bottom - top < 8) return null;
    return { x: left, y: top, width: right - left, height: bottom - top };
  };

  onMount(() => {
    const phone = window.matchMedia('(max-width: 767px)');
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      isPhone = phone.matches;
      reducedMotion = motion.matches;
    };
    sync();
    phone.addEventListener('change', sync);
    motion.addEventListener('change', sync);

    let frame = 0;
    let current: Element | null = null;
    let startedAt = 0;
    let from: { box: Box; card: { x: number; y: number } } | null = null;

    const follow = (now: number) => {
      frame = requestAnimationFrame(follow);
      // Keep the corner button off the panel's own controls.
      const panels = isPhone
        ? []
        : [find('[data-testid="chat-rail"]'), find('[data-testid="page-editor-sidebar"]')];
      const taken = panels.reduce(
        (sum, panel) => sum + (panel?.getBoundingClientRect().width ?? 0),
        0
      );
      if (Math.abs(taken - panelWidth) > 0.5) panelWidth = taken;

      const found = tour.status === 'active' ? step?.target() : null;
      const element = found && isUsable(found) ? found : null;

      if (!element) {
        current = null;
        if (spotlight) spotlight = null;
        return;
      }
      if (element !== current) {
        from = spotlight ? { box: { ...spotlight }, card: { ...cardAt } } : null;
        current = element;
        startedAt = now;
        const rect = element.getBoundingClientRect();
        if (rect.top < 72 || rect.bottom > innerHeight - 24)
          element.scrollIntoView({
            block: rect.height > innerHeight * 0.6 ? 'start' : 'center',
            behavior: 'instant'
          });
      }
      if (cardIndex !== index) cardIndex = index;
      const box = visibleBox(element);
      if (!box) {
        if (spotlight) spotlight = null;
        return;
      }

      const size = {
        width: card?.offsetWidth ?? 320,
        height: card?.offsetHeight ?? 180
      };
      const viewport = { width: innerWidth, height: innerHeight };
      const target = isPhone
        ? dockCard(box, size, viewport)
        : placeCard(box, size, viewport, step?.sides);

      // Glide from the last target. On first appearance, close in on it.
      const t = reducedMotion ? 1 : Math.min(1, (now - startedAt) / DURATION);
      const k = ease(t);
      const start = from?.box ?? {
        x: box.x - 48,
        y: box.y - 48,
        width: box.width + 96,
        height: box.height + 96
      };
      const next = {
        x: mix(start.x, box.x, k),
        y: mix(start.y, box.y, k),
        width: mix(start.width, box.width, k),
        height: mix(start.height, box.height, k)
      };
      const nextCard = from
        ? { x: mix(from.card.x, target.x, k), y: mix(from.card.y, target.y, k) }
        : target;
      if (
        !spotlight ||
        (Object.keys(next) as (keyof Box)[]).some(
          (key) => Math.abs(next[key] - spotlight![key]) > 0.1
        )
      )
        spotlight = next;
      if (Math.abs(nextCard.x - cardAt.x) > 0.1 || Math.abs(nextCard.y - cardAt.y) > 0.1)
        cardAt = nextCard;
    };
    frame = requestAnimationFrame(follow);

    // Nothing is blocked: a click elsewhere lifts the dimming and still lands.
    const onPointerDown = (event: PointerEvent) => {
      if (!shown || !(event.target instanceof Element)) return;
      if (card?.contains(event.target) || current?.contains(event.target)) return;
      pausedByClick = true;
      tour.pause();
    };
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || !shown) return;
      event.preventDefault();
      pause();
    };
    window.addEventListener('pointerdown', onPointerDown, { capture: true });
    window.addEventListener('keydown', onKeydown);
    return () => {
      cancelAnimationFrame(frame);
      phone.removeEventListener('change', sync);
      motion.removeEventListener('change', sync);
      window.removeEventListener('pointerdown', onPointerDown, {
        capture: true
      });
      window.removeEventListener('keydown', onKeydown);
    };
  });

  const appear = (node: Element) =>
    fly(node, { y: reducedMotion ? 0 : 8, duration: reducedMotion ? 0 : 220 });
  const dim = (node: Element) => fade(node, { duration: reducedMotion ? 0 : 200 });

  const findings = [
    { value: '2.38%', label: 'checkout errors, up from 0.42%' },
    { value: 'v2.14.3', label: 'the release it started with' },
    { value: '1.80 s', label: 'spent waiting for a database connection' }
  ];
</script>

{#if shown && spotlight}
  <div
    class="tour-spotlight"
    style:left={`${spotlight.x}px`}
    style:top={`${spotlight.y}px`}
    style:width={`${spotlight.width}px`}
    style:height={`${spotlight.height}px`}
    transition:dim
    aria-hidden="true"
    data-testid="tour-spotlight"
  ></div>
  <div
    bind:this={card}
    class="tour-card"
    style:left={`${cardAt.x}px`}
    style:top={`${cardAt.y}px`}
    role="dialog"
    aria-labelledby="tour-title"
    aria-describedby="tour-body"
    data-testid="tour-card"
    in:appear
    out:dim
  >
    <Button
      variant="ghost"
      size="icon-sm"
      class="text-muted-foreground absolute top-2 right-2"
      aria-label="Pause tour"
      onclick={pause}><IconX data-slot="button-icon" /></Button
    >
    {#key cardStep.id}
      <div in:dim aria-live="polite">
        <h2 id="tour-title" class="pr-8 text-sm font-medium">{cardStep.title}</h2>
        <p id="tour-body" class="text-muted-foreground mt-1 text-sm leading-5">
          {cardStep.body}
        </p>
      </div>
    {/key}
    <div class="mt-4 flex items-center gap-1">
      <span class="text-muted-foreground mr-auto text-sm tabular-nums"
        >{cardIndex + 1} of {stepCount}</span
      >
      {#if cardIndex > 0 && tour.visited[cardIndex - 1]}
        <Button variant="ghost" size="sm" onclick={back}>Back</Button>
      {/if}
      <Button bind:ref={action} size="sm" onclick={() => void cardStep.next()}
        >{isPhone && cardIndex === stepCount - 1 ? 'Finish' : cardStep.action}</Button
      >
    </div>
  </div>
{/if}

{#if tour.status === 'invite'}
  <div class="tour-halo" transition:dim aria-hidden="true" data-testid="tour-halo">
    <span class="tour-halo-ring"></span>
    <span class="tour-halo-ring"></span>
    <span class="tour-halo-ring"></span>
    <span class="tour-halo-shade"></span>
  </div>
  <section
    class="tour-card tour-corner"
    aria-labelledby="tour-invite-title"
    data-testid="tour-invite"
    in:appear
  >
    <h2 id="tour-invite-title" class="text-sm font-medium">Checkout is failing. Find out why.</h2>
    <p class="text-muted-foreground mt-1 text-sm leading-5">
      Follow one incident from the first question to the cause. It takes about a minute.
    </p>
    <div class="mt-4 flex justify-end gap-1">
      <Button variant="ghost" size="sm" onclick={tour.stop}>I'll look around</Button>
      <Button size="sm" onclick={start}>Show me</Button>
    </div>
  </section>
{:else if tour.status === 'paused'}
  <div
    class="tour-pill tour-pill-active"
    class:above-composer={onChatPage}
    style:--inset={`${panelWidth}px`}
    data-testid="tour-paused"
    in:appear
  >
    <button
      type="button"
      class="tour-pill-main"
      onclick={() => {
        pausedByClick = false;
        void tour.resume();
      }}
    >
      <svg viewBox="0 0 20 20" class="size-5 -rotate-90" aria-hidden="true">
        <circle cx="10" cy="10" r="8" class="tour-ring-track" />
        <circle
          cx="10"
          cy="10"
          r="8"
          class="tour-ring-progress"
          pathLength={stepCount}
          stroke-dasharray={`${reached} ${stepCount}`}
        />
      </svg>
      Continue tour
      <span class="tabular-nums opacity-65">{reached} of {stepCount}</span>
    </button>
    <button type="button" class="tour-pill-close" aria-label="End tour" onclick={tour.stop}
      ><IconX class="size-4" /></button
    >
  </div>
{:else if tour.status === 'off'}
  <div
    class="tour-pill"
    class:above-composer={onChatPage}
    style:--inset={`${panelWidth}px`}
    data-testid="tour-restart"
    in:appear
  >
    <button type="button" class="tour-pill-main" onclick={start}>
      {#if tour.completed}
        <IconRotateClockwise class="size-4" aria-hidden="true" /> Replay tour
      {:else}
        <IconRoute class="size-4" aria-hidden="true" /> Take the tour
      {/if}
    </button>
  </div>
{/if}

<Dialog.Root open={tour.status === 'finished'} onOpenChange={(open) => !open && tour.stop()}>
  <Dialog.Content class="gap-0 p-6 sm:max-w-md" data-testid="tour-finished">
    <Dialog.Title class="pr-8 text-lg font-medium tracking-tight"
      >From alert to answer in a minute</Dialog.Title
    >
    <Dialog.Description class="text-muted-foreground mt-1 text-sm leading-5">
      Payments ran out of database connections right after a release. Connect your app and ask about
      your own traffic.
    </Dialog.Description>
    <dl class="mt-5 divide-y border-y">
      {#each findings as { value, label } (value)}
        <div class="flex items-baseline gap-4 py-2.5">
          <dt class="text-muted-foreground order-2 text-sm">{label}</dt>
          <dd class="w-16 shrink-0 text-sm font-medium tabular-nums">{value}</dd>
        </div>
      {/each}
    </dl>
    <Button size="lg" class="mt-6 w-full" href={SIGN_UP_URL} target="_blank" rel="noopener"
      >Start free trial</Button
    >
    <p class="text-muted-foreground mt-2 text-center text-sm">{TRIAL_TERMS}</p>
    <div class="mt-4 flex justify-center gap-1">
      <Button variant="ghost" size="sm" onclick={tour.stop}>Keep exploring</Button>
      <Button variant="ghost" size="sm" href={SETUP_GUIDE_URL} target="_blank" rel="noopener"
        >See how setup works</Button
      >
    </div>
  </Dialog.Content>
</Dialog.Root>

<style>
  /* One element draws both the dimming and the edge, so they can't drift. */
  .tour-spotlight {
    position: fixed;
    z-index: 70;
    border-radius: 10px;
    pointer-events: none;
    box-shadow:
      0 0 0 1.5px var(--background),
      0 0 0 200vmax rgb(9 9 11 / 0.5);
  }

  :global(.dark) .tour-spotlight {
    box-shadow:
      0 0 0 1.5px rgb(255 255 255 / 0.35),
      0 0 0 200vmax rgb(0 0 0 / 0.66);
  }

  .tour-card {
    position: fixed;
    border: 1px solid var(--border);
    background: var(--popover);
    color: var(--popover-foreground);
    box-shadow: 0 12px 32px -12px rgb(0 0 0 / 0.28);
  }

  .tour-card {
    z-index: 71;
    width: min(20rem, calc(100vw - 24px));
    padding: 1rem;
    border-radius: 12px;
  }

  .tour-pill {
    position: fixed;
    z-index: 45;
    right: calc(16px + var(--inset, 0px));
    bottom: 16px;
    display: flex;
    align-items: center;
    height: 40px;
    padding: 3px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--popover);
    color: var(--popover-foreground);
    font-size: 0.875rem;
    font-weight: 500;
    box-shadow: 0 8px 24px -10px rgb(0 0 0 / 0.3);
  }

  /* Clear the docked composer and its send button. */
  .tour-pill.above-composer {
    bottom: 132px;
  }

  /* Inverted while there is something to go back to. */
  .tour-pill-active {
    border-color: transparent;
    background: var(--foreground);
    color: var(--background);
  }

  .tour-pill button {
    display: inline-flex;
    align-items: center;
    height: 100%;
    border-radius: 999px;
    cursor: pointer;
    transition: background-color 150ms ease-out;
  }

  .tour-pill button:hover {
    background: color-mix(in oklab, currentColor 12%, transparent);
  }

  .tour-pill button:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: -2px;
  }

  .tour-pill-main {
    gap: 8px;
    padding-inline: 10px 12px;
  }

  .tour-pill-close {
    justify-content: center;
    width: 32px;
    opacity: 0.7;
  }

  .tour-pill-close:hover {
    opacity: 1;
  }

  .tour-ring-track,
  .tour-ring-progress {
    fill: none;
    stroke: currentColor;
    stroke-width: 2.5;
  }

  .tour-ring-track {
    opacity: 0.25;
  }

  .tour-ring-progress {
    transition: stroke-dasharray 300ms ease-out;
  }

  /* Dims the corner the invite sits in. Everything is centered on the corner,
     and the rings leave from where the dimming fades out. */
  .tour-halo {
    --reach: min(34rem, 105vw);
    position: fixed;
    z-index: 44;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
  }

  .tour-halo > span {
    position: absolute;
    right: calc(var(--reach) * -1);
    bottom: calc(var(--reach) * -1);
    width: calc(var(--reach) * 2);
    height: calc(var(--reach) * 2);
    border-radius: 50%;
  }

  /* The same dark as the spotlight's dimming, gathered into the corner. */
  .tour-halo-shade {
    --shade: 9 9 11;
    background: radial-gradient(
      closest-side,
      rgb(var(--shade) / 0.72),
      rgb(var(--shade) / 0.5) 45%,
      rgb(var(--shade) / 0.17) 78%,
      transparent
    );
  }

  :global(.dark) .tour-halo-shade {
    --shade: 0 0 0;
    background: radial-gradient(
      closest-side,
      rgb(var(--shade) / 0.9),
      rgb(var(--shade) / 0.66) 45%,
      rgb(var(--shade) / 0.24) 78%,
      transparent
    );
  }

  .tour-halo-ring {
    border: 2px solid var(--primary);
    opacity: 0;
    animation: tour-pulse 3.6s cubic-bezier(0.2, 0.6, 0.35, 1) infinite;
  }

  .tour-halo-ring:nth-child(2) {
    animation-delay: 1.2s;
  }

  .tour-halo-ring:nth-child(3) {
    animation-delay: 2.4s;
  }

  @keyframes tour-pulse {
    from {
      transform: scale(0.86);
      opacity: 0;
    }
    18% {
      opacity: 0.55;
    }
    to {
      transform: scale(1.3);
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .tour-halo-ring {
      animation: none;
    }
  }

  .tour-corner {
    z-index: 45;
    right: 16px;
    bottom: 16px;
  }

  @media (max-width: 767px) {
    .tour-card {
      width: calc(100vw - 24px);
    }

    .tour-corner {
      right: 12px;
      bottom: 12px;
    }

    .tour-pill {
      right: 12px;
      bottom: 12px;
    }
  }
</style>
