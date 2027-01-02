<script lang="ts">
  import { useChatState } from '@app/lib/chat/chat-state.svelte';
  import { track } from '@repo/analytics';
  import { Button } from '@repo/components/ui/button';
  import * as Dialog from '@repo/components/ui/dialog';
  import { IconPointerFilled, IconRotateClockwise, IconRoute, IconX } from '@tabler/icons-svelte';
  import { onMount, tick, untrack } from 'svelte';
  import { fade, fly } from 'svelte/transition';
  import { FEATURED_TRACE_ID } from '../fixtures/demo-data';
  import { getDemoQuestions } from '../scout/answers';
  import { SETUP_GUIDE_URL, SIGN_UP_URL } from '../sign-up';
  import { goto } from '../stubs/app-navigation';
  import { APP_ID, DEFAULT_PATH, page } from '../stubs/app-state.svelte';
  import { dockCard, placeCard, type Box, type Side } from './placement';
  import ReleaseChart from './release-chart.svelte';
  import { tour } from './state.svelte';

  type Step = {
    id: string;
    matches: (url: URL) => boolean;
    target: () => Element | null | undefined;
    title: string;
    body: string;
    /** What to do on the page itself, when the target can be used directly. */
    hint?: () => string;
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
      hint: () =>
        chat.composerDraft.trim() ? 'Press send to ask it.' : 'Click the question to use it.',
      action: 'Ask Scout',
      next: askScout,
      sides: ['bottom']
    },
    {
      id: 'answer',
      matches: (url) => url.pathname.startsWith(`/a/${APP_ID}/chat/`),
      target: () => releaseLink()?.closest('[data-chat-message]'),
      title: 'An answer you can check',
      body: 'Scout read the incident, the release and a failed request, and links to each one.',
      hint: () => 'Click v2.14.3 in the answer.',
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
      hint: () => (isPhone ? '' : 'Click the highlighted row.'),
      action: 'Look inside',
      next: () => {
        // Phones show span details in a sheet that would cover the tour.
        if (isPhone) return finish();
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
      next: () => finish(),
      sides: ['left']
    }
  ];

  let isPhone = $state(false);
  let reducedMotion = false;
  let card = $state<HTMLElement>();
  let action = $state<HTMLElement | null>(null);
  let trialButton = $state<HTMLElement | null>(null);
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

  // How the visitor reached the step: our button, or the product itself.
  let via: 'start' | 'button' | 'back' | 'product' = 'product';
  let trackedStep = '';
  const stepProperties = () => ({
    step: cardStep.id,
    step_number: cardIndex + 1
  });
  const leave = (reason: 'closed' | 'escape' | 'clicked_away' | 'navigated') => {
    pausedByClick = reason === 'clicked_away';
    track('demo_tour_paused', { ...stepProperties(), reason });
    tour.pause();
  };
  const finish = () => {
    track('demo_tour_completed');
    tour.finish();
  };
  const next = () => {
    via = 'button';
    void cardStep.next();
  };

  $effect(() => {
    if (!shown) return;
    const id = cardStep.id;
    untrack(() => {
      if (trackedStep === id) return;
      trackedStep = id;
      track('demo_tour_step_viewed', { ...stepProperties(), via });
      via = 'product';
    });
  });

  $effect(() => {
    const at = index;
    const href = page.url.pathname + page.url.search;
    untrack(() => {
      if (at < 0) {
        if (tour.status === 'active') leave('navigated');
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
    track('demo_tour_started', {
      source: tour.status === 'invite' ? 'invite' : tour.completed ? 'replay' : 'corner'
    });
    via = 'start';
    trackedStep = '';
    chat.composerDraft = '';
    return tour.start();
  };
  const decline = () => {
    track('demo_tour_declined');
    tour.stop();
  };
  const resume = () => {
    pausedByClick = false;
    track('demo_tour_resumed', { step_number: reached });
    return tour.resume();
  };
  const end = () => {
    track('demo_tour_ended', { step_number: reached });
    tour.stop();
  };
  const back = async () => {
    const previous = tour.visited[index - 1];
    if (!previous) return;
    via = 'back';
    await goto(previous);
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
      leave('clicked_away');
    };
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || !shown) return;
      event.preventDefault();
      leave('escape');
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
</script>

{#if shown && spotlight}
  <div
    class="tour-spotlight"
    style:left={`${Math.round(spotlight.x)}px`}
    style:top={`${Math.round(spotlight.y)}px`}
    style:width={`${Math.round(spotlight.width)}px`}
    style:height={`${Math.round(spotlight.height)}px`}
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
      onclick={() => leave('closed')}><IconX data-slot="button-icon" /></Button
    >
    {#key cardStep.id}
      <div in:dim aria-live="polite">
        <h2 id="tour-title" class="pr-8 text-sm font-medium">{cardStep.title}</h2>
        <p id="tour-body" class="text-muted-foreground mt-1 text-sm leading-5">
          {cardStep.body}
        </p>
        {#if cardStep.hint?.()}
          <p class="text-secondary-foreground mt-2 flex items-center gap-1.5 text-sm leading-5">
            <IconPointerFilled
              class="text-muted-foreground size-3.5 shrink-0"
              aria-hidden="true"
            />{cardStep.hint()}
          </p>
        {/if}
      </div>
    {/key}
    <div class="mt-4 flex items-center gap-1">
      <span class="text-muted-foreground mr-auto text-sm tabular-nums"
        >{cardIndex + 1} of {stepCount}</span
      >
      {#if cardIndex > 0 && tour.visited[cardIndex - 1]}
        <Button variant="ghost" size="sm" onclick={back}>Back</Button>
      {/if}
      <Button bind:ref={action} size="sm" onclick={next}
        >{isPhone && cardIndex === stepCount - 1 ? 'Finish' : cardStep.action}</Button
      >
    </div>
  </div>
{/if}

{#if tour.status === 'invite'}
  <div class="tour-halo" transition:dim aria-hidden="true" data-testid="tour-halo">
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
      <Button variant="ghost" size="sm" onclick={decline}>I'll look around</Button>
      <Button size="sm" onclick={start}>Show me</Button>
    </div>
  </section>
{:else if tour.status === 'paused' || tour.status === 'off'}
  <div
    class="tour-dock"
    class:above-composer={onChatPage}
    style:--inset={`${panelWidth}px`}
    data-testid={tour.status === 'paused' ? 'tour-paused' : 'tour-restart'}
    in:appear
  >
    {#if tour.status === 'paused'}
      <Button variant="ink" class="rounded-r-none" onclick={() => void resume()}>
        Continue tour
        <span class="tabular-nums opacity-60">{reached} of {stepCount}</span>
      </Button>
      <Button
        variant="ink"
        size="icon"
        class="border-l-background/20 rounded-l-none bg-clip-border"
        aria-label="End tour"
        onclick={end}><IconX data-slot="button-icon" /></Button
      >
    {:else}
      <Button variant="ink" onclick={start}>
        {#if tour.completed}
          <IconRotateClockwise data-slot="button-icon" /> Replay tour
        {:else}
          <IconRoute data-slot="button-icon" /> Take the tour
        {/if}
      </Button>
    {/if}
  </div>
{/if}

<Dialog.Root open={tour.status === 'finished'} onOpenChange={(open) => !open && tour.stop()}>
  <Dialog.Content
    class="gap-0 overflow-hidden p-0 sm:max-w-md"
    showCloseButton={false}
    onOpenAutoFocus={(event) => {
      // Not the link in the text, which comes first.
      event.preventDefault();
      trialButton?.focus();
    }}
    data-testid="tour-finished"
  >
    <ReleaseChart />
    <div class="p-6">
      <Dialog.Title class="text-xl font-medium tracking-tight text-balance"
        >Now ask about your own app</Dialog.Title
      >
      <Dialog.Description class="text-muted-foreground mt-2 text-sm leading-5">
        You went from an alert to a full connection pool in {stepCount === 4 ? 'four' : 'five'} steps.
        <a
          href={SETUP_GUIDE_URL}
          target="_blank"
          rel="noopener"
          class="text-foreground underline underline-offset-4"
          onclick={() => track('setup_guide_clicked', { placement: 'demo_tour_finished' })}
          >Connect your app with OpenTelemetry</a
        > and Scout can do the same with your traffic.
      </Dialog.Description>
      <div class="mt-6 flex flex-col gap-2 sm:flex-row sm:*:flex-1">
        <Button
          bind:ref={trialButton}
          href={SIGN_UP_URL}
          target="_blank"
          rel="noopener"
          onclick={() => track('signup_clicked', { placement: 'demo_tour_finished' })}
          >Start free trial</Button
        >
        <Button variant="outline" onclick={tour.stop}>Keep exploring</Button>
      </div>
    </div>
  </Dialog.Content>
</Dialog.Root>

<style>
  .tour-spotlight {
    position: fixed;
    z-index: 70;
    pointer-events: none;
  }

  /* The dimming fades to clear around the target. The outer shadow covers the
     page and the inset one carries on from the same edge. Keep that edge square:
     on a curve the join between them shows. */
  .tour-spotlight::before {
    position: absolute;
    inset: -26px;
    box-shadow:
      inset 0 0 14px 16px var(--overlay),
      0 0 0 200vmax var(--overlay);
    content: '';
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

  .tour-dock {
    position: fixed;
    z-index: 45;
    right: calc(16px + var(--inset, 0px));
    bottom: 16px;
    display: flex;
    border-radius: var(--radius-lg);
    box-shadow: 0 8px 24px -10px rgb(0 0 0 / 0.35);
  }

  /* Clear the docked composer and its send button. */
  .tour-dock.above-composer {
    bottom: 132px;
  }

  /* Dims the corner the invite sits in, centered on the corner. */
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

    .tour-dock {
      right: 12px;
      bottom: 12px;
    }
  }
</style>
