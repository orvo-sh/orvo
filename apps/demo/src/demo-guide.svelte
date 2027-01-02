<script lang="ts">
  import { goto } from "./stubs/app-navigation";
  import { page } from "$app/state";
  import { IconRotateClockwise, IconX } from "@tabler/icons-svelte";
  import { onMount } from "svelte";
  import { DEFAULT_PATH } from "./stubs/app-state.svelte";

  type Side = "top" | "bottom" | "left" | "right";

  type StepCandidate = {
    key: string;
    step: string;
    text: string;
    preferredSide: Side;
    findTarget: () => HTMLElement | null;
    measureEl?: (target: HTMLElement) => HTMLElement;
    noAutoScroll?: boolean;
    isCompletion?: boolean;
  };

  const DISMISSED_KEY = "orvo-demo-coachmark-v2-dismissed";
  const PROGRESS_KEY = "orvo-demo-coachmark-v2-progress";

  const readStoredFlag = (key: string) => {
    try {
      return (
        typeof sessionStorage !== "undefined" &&
        sessionStorage.getItem(key) === "1"
      );
    } catch {
      return false;
    }
  };

  const writeStoredFlag = (key: string, enabled: boolean) => {
    try {
      if (typeof sessionStorage === "undefined") return;
      if (enabled) sessionStorage.setItem(key, "1");
      else sessionStorage.removeItem(key);
    } catch {
      // Ignore private-mode storage restrictions.
    }
  };

  let dismissed = $state(readStoredFlag(DISMISSED_KEY));
  let completed = $state(readStoredFlag(`${PROGRESS_KEY}:done`));
  let domRevision = $state(0);
  let viewportRevision = $state(0);

  let guideRootEl = $state<HTMLDivElement | null>(null);
  let tooltipEl = $state<HTMLDivElement | null>(null);
  let coords = $state<{
    x: number;
    y: number;
    side: Side;
    arrowX: number | null;
    arrowY: number | null;
    visible: boolean;
    targetKey: string;
    ringLeft: number;
    ringTop: number;
    ringWidth: number;
    ringHeight: number;
  }>({
    x: -9999,
    y: -9999,
    side: "bottom",
    arrowX: null,
    arrowY: null,
    visible: false,
    targetKey: "",
    ringLeft: 0,
    ringTop: 0,
    ringWidth: 0,
    ringHeight: 0,
  });

  const scrolledKeys = new Set<string>();
  let guideHome: HTMLElement | null = null;

  const setCoordsIfChanged = (next: typeof coords) => {
    if (
      coords.x === next.x &&
      coords.y === next.y &&
      coords.side === next.side &&
      coords.arrowX === next.arrowX &&
      coords.arrowY === next.arrowY &&
      coords.visible === next.visible &&
      coords.targetKey === next.targetKey &&
      coords.ringLeft === next.ringLeft &&
      coords.ringTop === next.ringTop &&
      coords.ringWidth === next.ringWidth &&
      coords.ringHeight === next.ringHeight
    ) {
      return;
    }
    coords = next;
  };

  const dismiss = () => {
    dismissed = true;
    writeStoredFlag(DISMISSED_KEY, true);
    if (activeStep?.isCompletion) {
      completed = true;
      writeStoredFlag(`${PROGRESS_KEY}:done`, true);
    }
  };

  const restart = () => {
    dismissed = false;
    completed = false;
    scrolledKeys.clear();
    writeStoredFlag(DISMISSED_KEY, false);
    writeStoredFlag(`${PROGRESS_KEY}:done`, false);
    void goto(DEFAULT_PATH, { state: {} });
    domRevision += 1;
  };

  const guideBack = () => {
    const section = page.url.pathname.split("/")[3];
    if (section === "logs" && page.url.searchParams.has("log")) {
      const url = new URL(page.url);
      url.searchParams.delete("log");
      void goto(url);
      return;
    }
    if (section === "logs") {
      void goto(
        "/a/app_orvo/traces/8f3a9c2e7b104d65a1f092bc4e836d70?span=pool",
      );
      return;
    }
    if (section === "traces" && page.params.trace_id) {
      const params = new URLSearchParams(page.url.searchParams);
      params.delete("span");
      void goto(`/a/app_orvo/traces?${params}`);
      return;
    }
    void goto(
      section === "traces"
        ? "/a/app_orvo/deployments/dep_v2_14_3"
        : DEFAULT_PATH,
    );
  };

  const isVisibleElement = (el: Element | null): el is HTMLElement => {
    if (!(el instanceof HTMLElement)) return false;
    if (el.closest("[inert], [aria-hidden='true']")) return false;
    const style = window.getComputedStyle(el);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      Number(style.opacity) === 0
    ) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 1 && rect.height > 1;
  };

  const firstVisible = (selector: string): HTMLElement | null => {
    for (const node of document.querySelectorAll(selector)) {
      if (isVisibleElement(node)) return node;
    }
    return null;
  };

  const isInViewport = (el: HTMLElement | null, pad = 28) => {
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    return rect.top < window.innerHeight - pad && rect.bottom > pad;
  };

  const hasTraceIdFilter = (params: URLSearchParams) =>
    params.getAll("filter").some((raw) => {
      try {
        const filter = JSON.parse(raw);
        return (
          ["trace_id", "trace.id"].includes(filter.attribute) &&
          filter.operator === "eq" &&
          filter.value === "8f3a9c2e7b104d65a1f092bc4e836d70"
        );
      } catch {
        return false;
      }
    });

  // Resolve only real, currently rendered controls. Route state supplies the
  // record/selection evidence; DOM changes only refresh portal and menu targets.
  const activeStep = $derived.by((): StepCandidate | null => {
    void domRevision;
    void viewportRevision;
    if (dismissed || completed) return null;
    const [, , , section = "overview", id] = page.url.pathname.split("/");
    const params = page.url.searchParams;
    const mobile = typeof window !== "undefined" && window.innerWidth < 768;
    const step = (
      key: string,
      number: string,
      text: string,
      selector: string,
      side: Side = "bottom",
      noAutoScroll = false,
    ): StepCandidate => ({
      key,
      step: number,
      text,
      preferredSide: side,
      noAutoScroll,
      findTarget: () => firstVisible(selector),
    });
    const errorTraces =
      'section[aria-label="Explore telemetry"] a[href*="trace.status"]';
    const featured = "8f3a9c2e7b104d65a1f092bc4e836d70";
    if (section === "overview") {
      // The native release popover owns the next action; never stack two tips.
      if (firstVisible('[aria-label="Deployment details"]')) return null;
      return {
        ...step(
          "release-pin",
          "1 of 6 · Release",
          "Cartlane’s checkout errors rose after v2.14.3. Follow one failed payment to find why. Start with the release marker.",
          '[aria-label="Inspect deployment v2.14.3"]',
          "top",
        ),
        measureEl: (el) =>
          el.firstElementChild instanceof HTMLElement
            ? el.firstElementChild
            : el,
      };
    }
    if (section === "deployments" && !id)
      return step(
        "release-row",
        "1 of 6 · Release",
        "Open v2.14.3, the payments release just before errors rose.",
        '[data-slot="sidebar-inset"] a[href$="/deployments/dep_v2_14_3"]',
      );
    if (section === "deployments" && id === "dep_v2_14_3") {
      if (mobile && !isInViewport(firstVisible(errorTraces), 36))
        return step(
          "comparison",
          "2 of 6 · Regression",
          "Errors rose from 0.42% to 2.38%; p95 more than doubled. Scroll to Error traces to follow a failed request.",
          'section[aria-label="Performance comparison"] h2',
          "bottom",
          true,
        );
      return step(
        "error-traces",
        "2 of 6 · Regression",
        "Errors rose 0.42% → 2.38%. Open Error traces.",
        errorTraces,
        "bottom",
        mobile,
      );
    }
    if (section === "traces") {
      if (id && id !== featured) return null;
      if (!id)
        return step(
          "checkout",
          "3 of 6 · Request",
          "Open the failed 1.84s checkout. Its 28 spans show where the time went.",
          `[data-trace-id="${featured}"]`,
          "bottom",
        );
      if (params.get("span") === "pool")
        return step(
          "correlate",
          "5 of 6 · Correlate",
          "A 1.80s wait, no idle connections. Open this trace’s logs with its ID and time range already set.",
          "[data-demo-correlated-logs]",
          mobile ? "bottom" : "left",
        );
      return {
        ...step(
          "pool",
          "4 of 6 · Bottleneck",
          "Select postgres.pool.acquire: almost the whole request is spent waiting for a connection.",
          '[data-span-id="pool"]',
          "right",
        ),
        measureEl: (el) =>
          ((mobile
            ? el.firstElementChild
            : el.querySelector(
                ":scope > div:nth-child(2) .absolute.top-1\\/2",
              )) as HTMLElement) ?? el,
      };
    }
    if (section !== "logs" || !hasTraceIdFilter(params)) return null;
    if (params.get("log") === "cartlane-003") {
      const evidence = step(
        "confirmed",
        "6 of 6 · Finding",
        "Checkout failed waiting for PostgreSQL: 20 active connections, none idle. The regression follows v2.14.3. Review its timeout change and pool capacity.",
        '[data-testid="log-detail-panel"] > section:first-child',
        mobile ? "bottom" : "left",
        true,
      );
      evidence.isCompletion = true;
      return evidence;
    }
    return step(
      "timeout-log",
      "6 of 6 · Evidence",
      "One request, eight events, in time order. Open the payments timeout.",
      '[data-log-id="cartlane-003"]',
      "bottom",
    );
  });

  const findNearestScrollParent = (el: HTMLElement): HTMLElement | null => {
    let parent = el.parentElement;
    while (parent && parent !== document.body) {
      const style = window.getComputedStyle(parent);
      if (
        /(auto|scroll)/.test(style.overflowY) &&
        parent.scrollHeight > parent.clientHeight + 4
      ) {
        return parent;
      }
      parent = parent.parentElement;
    }
    return null;
  };

  const ensureScrolledIntoContainerOnce = (
    candidate: StepCandidate,
    target: HTMLElement,
  ) => {
    if (candidate.noAutoScroll || scrolledKeys.has(candidate.key)) return;
    scrolledKeys.add(candidate.key);
    const container = findNearestScrollParent(target);
    const rect = target.getBoundingClientRect();
    const boundsTop = container ? container.getBoundingClientRect().top : 0;
    const boundsBottom = container
      ? container.getBoundingClientRect().bottom
      : window.innerHeight;

    if (rect.top < boundsTop + 16 || rect.bottom > boundsBottom - 16) {
      target.scrollIntoView({ block: "center", inline: "nearest" });
    }
  };

  const updatePosition = () => {
    const candidate = activeStep;
    const target = candidate?.findTarget();
    const modal = target?.closest('[data-slot="sheet-content"]');
    if (guideRootEl && target && modal && window.innerWidth < 768) {
      // On a phone, place the anchored tip in the sheet's flow. Evidence stays
      // readable and the sheet's native focus/outside-click boundary is intact.
      const anchor =
        candidate?.key === "correlate" ? target.parentElement : target;
      if (anchor?.parentElement && anchor.nextElementSibling !== guideRootEl)
        anchor.after(guideRootEl);
      guideRootEl.dataset.inline = "true";
    } else if (guideRootEl && guideHome) {
      delete guideRootEl.dataset.inline;
      if (guideRootEl.parentElement !== guideHome)
        guideHome.appendChild(guideRootEl);
    }
    if (!candidate || !tooltipEl) {
      setCoordsIfChanged({ ...coords, visible: false });
      return;
    }

    const rawTarget = candidate.findTarget();
    if (!rawTarget) {
      setCoordsIfChanged({ ...coords, visible: false });
      return;
    }

    ensureScrolledIntoContainerOnce(candidate, rawTarget);

    const anchorEl = candidate.measureEl
      ? candidate.measureEl(rawTarget)
      : rawTarget;
    const rect = anchorEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    if (
      rect.bottom < 8 ||
      rect.top > vh - 8 ||
      rect.right < 8 ||
      rect.left > vw - 8
    ) {
      setCoordsIfChanged({ ...coords, visible: false });
      return;
    }

    const margin = 12;
    const contentLeft = Math.max(
      0,
      document
        .querySelector('[data-slot="sidebar-inset"]')
        ?.getBoundingClientRect().left ?? 0,
    );
    const gap = 10;
    const tipRect = tooltipEl.getBoundingClientRect();
    const tipW = tipRect.width || Math.min(280, vw - 24);
    const tipH = tipRect.height || 72;

    const visLeft = Math.max(margin, rect.left);
    const visRight = Math.min(vw - margin, rect.right);
    const anchorX =
      visRight >= visLeft
        ? (visLeft + visRight) / 2
        : rect.left + rect.width / 2;
    const visTop = Math.max(margin, rect.top);
    const visBottom = Math.min(vh - margin, rect.bottom);
    const anchorY =
      visBottom >= visTop
        ? (visTop + visBottom) / 2
        : rect.top + rect.height / 2;

    const space: Record<Side, number> = {
      top: rect.top - margin - gap,
      bottom: vh - rect.bottom - margin - gap,
      left: rect.left - contentLeft - margin - gap,
      right: vw - rect.right - margin - gap,
    };

    const fits = (side: Side) =>
      side === "top" || side === "bottom"
        ? space[side] >= tipH
        : space[side] >= tipW && vw >= 640;

    const fallbacks: Record<Side, Side[]> = {
      top: ["top", "bottom", "right", "left"],
      bottom: ["bottom", "top", "right", "left"],
      right: ["right", "bottom", "top", "left"],
      left: ["left", "top", "bottom", "right"],
    };

    const clampX = (value: number) =>
      Math.min(
        Math.max(contentLeft + margin, value),
        Math.max(contentLeft + margin, vw - tipW - margin),
      );
    const clampY = (value: number) =>
      Math.min(Math.max(margin, value), Math.max(margin, vh - tipH - margin));
    const obstacles = Array.from(
      document.querySelectorAll(
        'h1, h2, h3, [data-slot="card-header"], [data-testid="span-detail-panel"] section, [data-testid="log-detail-panel"] section:first-child, [aria-label="Deployment details"]',
      ),
    )
      .filter((node) => !rawTarget.contains(node) && !node.contains(rawTarget))
      .map((node) => node.getBoundingClientRect());
    if (candidate.key === "release-pin") {
      const chart = rawTarget
        .closest('[data-slot="card"]')
        ?.getBoundingClientRect();
      if (chart)
        obstacles.push({
          left: rect.left,
          right: chart.right,
          top: rect.bottom,
          bottom: chart.bottom - 24,
        } as DOMRect);
    }
    // Protect the sticky span-name column; a coachmark belongs over the lane.
    if (candidate.key === "pool") {
      const label = rawTarget.firstElementChild?.getBoundingClientRect();
      if (label)
        obstacles.push({
          ...label,
          left: label.left,
          right: label.right,
          top: 56,
          bottom: vh,
        } as DOMRect);
    }
    const overlap = (x: number, y: number, obstacle: DOMRect) =>
      Math.max(
        0,
        Math.min(x + tipW, obstacle.right) - Math.max(x, obstacle.left),
      ) *
      Math.max(
        0,
        Math.min(y + tipH, obstacle.bottom) - Math.max(y, obstacle.top),
      );
    const placements = fallbacks[candidate.preferredSide].flatMap(
      (side, rank) => {
        if (!fits(side)) return [];
        const vertical = side === "top" || side === "bottom";
        return [-1, 0, 1].map((shift) => {
          const x = clampX(
            vertical
              ? anchorX - tipW / 2 + (shift * tipW) / 2
              : side === "right"
                ? rect.right + gap
                : rect.left - gap - tipW,
          );
          const y = clampY(
            vertical
              ? side === "top"
                ? rect.top - gap - tipH
                : rect.bottom + gap
              : anchorY - tipH / 2 + (shift * tipH) / 2,
          );
          const penalty =
            overlap(x, y, rect) * 100 +
            obstacles.reduce(
              (sum, obstacle) => sum + overlap(x, y, obstacle),
              0,
            );
          return {
            side,
            x,
            y,
            score: penalty + rank * 80 + Math.abs(shift) * 8,
          };
        });
      },
    );
    placements.sort((a, b) => a.score - b.score);
    const { side, x, y } = placements[0] ?? {
      side: "bottom" as Side,
      x: clampX(anchorX - tipW / 2),
      y: clampY(rect.bottom + gap),
    };

    const arrowPad = 14;
    const arrowX =
      side === "top" || side === "bottom"
        ? Math.min(
            Math.max(arrowPad, anchorX - x),
            Math.max(arrowPad, tipW - arrowPad),
          )
        : null;
    const arrowY =
      side === "left" || side === "right"
        ? Math.min(
            Math.max(arrowPad, anchorY - y),
            Math.max(arrowPad, tipH - arrowPad),
          )
        : null;

    const ringPadding = rect.width <= 20 && rect.height <= 20 ? 4 : 2;
    const ringLeft = Math.max(1, Math.round(rect.left - ringPadding));
    const ringTop = Math.max(1, Math.round(rect.top - ringPadding));
    const ringRight = Math.min(vw - 1, Math.round(rect.right + ringPadding));
    const ringBottom = Math.min(vh - 1, Math.round(rect.bottom + ringPadding));

    setCoordsIfChanged({
      targetKey: candidate.key,
      ringLeft,
      ringTop,
      ringWidth: Math.max(0, ringRight - ringLeft),
      ringHeight: Math.max(0, ringBottom - ringTop),
      x: Math.round(x),
      y: Math.round(y),
      side,
      arrowX: arrowX !== null ? Math.round(arrowX) : null,
      arrowY: arrowY !== null ? Math.round(arrowY) : null,
      visible: true,
    });
  };

  $effect(() => {
    void activeStep?.key;
    void page.url.href;
    const frame = requestAnimationFrame(updatePosition);
    // Detail rails may finish mounting/animating after the first layout frame.
    const settled = setTimeout(updatePosition, 400);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(settled);
    };
  });

  onMount(() => {
    guideHome = guideRootEl?.parentElement ?? null;
    let layoutRaf = 0;
    let domRaf = 0;
    let lastWidth = window.innerWidth;

    const scheduleLayoutOnly = () => {
      if (layoutRaf) return;
      layoutRaf = requestAnimationFrame(() => {
        layoutRaf = 0;
        if (
          window.innerWidth !== lastWidth ||
          (window.innerWidth < 768 &&
            page.url.pathname.includes("/deployments/"))
        ) {
          lastWidth = window.innerWidth;
          viewportRevision += 1;
        }
        updatePosition();
      });
    };

    const scheduleDomCheck = (records: MutationRecord[]) => {
      const hasExternalMutation = records.some(
        (r) => !guideRootEl || !guideRootEl.contains(r.target),
      );
      if (!hasExternalMutation || domRaf) return;
      domRaf = requestAnimationFrame(() => {
        domRaf = 0;
        domRevision += 1;
        updatePosition();
      });
    };

    const handleKeydown = (event: KeyboardEvent) => {
      if (
        event.key !== "Escape" ||
        event.defaultPrevented ||
        dismissed ||
        !activeStep ||
        !coords.visible
      ) {
        return;
      }
      if (
        event.target instanceof Element &&
        event.target.closest(
          "input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='dialog'], [role='alertdialog'], [role='menu'], [role='listbox']",
        )
      ) {
        return;
      }
      if (
        document.querySelector(
          "[aria-modal='true'][data-state='open'], [data-slot='dialog-content'][data-state='open'], [data-slot='alert-dialog-content'][data-state='open'], [data-slot='popover-content'][data-state='open'], [data-slot='dropdown-menu-content'][data-state='open'], [data-slot='select-content'][data-state='open'], [data-slot='sheet-content'][data-state='open'], [data-testid='logs-toolbar'] .rounded-b-none, [data-testid='traces-toolbar'] .rounded-b-none",
        )
      ) {
        return;
      }
      dismiss();
    };

    const observer = new MutationObserver(scheduleDomCheck);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-state", "aria-hidden", "aria-expanded"],
    });

    window.addEventListener("resize", scheduleLayoutOnly, { passive: true });
    window.addEventListener("scroll", scheduleLayoutOnly, {
      capture: true,
      passive: true,
    });
    window.addEventListener("keydown", handleKeydown);

    return () => {
      if (layoutRaf) cancelAnimationFrame(layoutRaf);
      if (domRaf) cancelAnimationFrame(domRaf);
      observer.disconnect();
      window.removeEventListener("resize", scheduleLayoutOnly);
      window.removeEventListener("scroll", scheduleLayoutOnly, {
        capture: true,
      });
      window.removeEventListener("keydown", handleKeydown);
    };
  });
</script>

<div bind:this={guideRootEl} data-demo-guide-root>
  {#if activeStep}
    {#if coords.visible && coords.targetKey === activeStep.key && !activeStep.isCompletion && activeStep.key !== "comparison"}
      <div
        aria-hidden="true"
        data-testid="demo-target-highlight"
        class="demo-target-highlight"
        style:left={`${coords.ringLeft}px`}
        style:top={`${coords.ringTop}px`}
        style:width={`${coords.ringWidth}px`}
        style:height={`${coords.ringHeight}px`}
        class:rounded-full={coords.ringWidth <= 30 && coords.ringHeight <= 30}
      ></div>
    {/if}
    <div
      bind:this={tooltipEl}
      role="region"
      aria-label="Investigation guide"
      data-testid="demo-coachmark"
      data-step={activeStep.step}
      inert={!coords.visible || coords.targetKey !== activeStep.key}
      data-side={coords.side}
      class="bg-primary text-primary-foreground fixed top-0 left-0 z-[60] w-[min(304px,calc(100vw-24px))] rounded-lg px-3.5 py-3 text-xs shadow-md transition-opacity duration-150 select-none"
      class:opacity-100={coords.visible && coords.targetKey === activeStep.key}
      class:opacity-0={!coords.visible || coords.targetKey !== activeStep.key}
      class:pointer-events-auto={coords.visible &&
        coords.targetKey === activeStep.key}
      class:pointer-events-none={!coords.visible ||
        coords.targetKey !== activeStep.key}
      style:transform={`translate3d(${coords.x}px, ${coords.y}px, 0)`}
    >
      <div class="flex items-start justify-between gap-2.5">
        <div class="min-w-0 flex-1 space-y-1">
          <div class="flex min-h-6 items-center justify-between gap-2">
            <span
              class="text-primary-foreground/80 font-mono text-[11px] leading-none font-medium tabular-nums"
              >{activeStep.step}</span
            >
            {#if activeStep.key !== "release-pin"}
              <button
                type="button"
                class="min-h-6 rounded px-1 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-white"
                onclick={guideBack}>Back</button
              >
            {/if}
          </div>
          <p
            aria-live="polite"
            class="text-primary-foreground leading-snug font-normal"
          >
            {activeStep.text}
          </p>
        </div>
        <button
          type="button"
          aria-label="Dismiss guide"
          data-testid="dismiss-demo-guide"
          class="text-primary-foreground/75 hover:text-primary-foreground -mt-1 -mr-1 inline-flex size-7 shrink-0 items-center justify-center rounded-sm transition-colors hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none"
          onclick={dismiss}
        >
          <IconX class="size-3.5" />
        </button>
      </div>

      {#if activeStep.isCompletion || activeStep.key === "comparison"}
        <div class="mt-2 flex flex-wrap items-center gap-2">
          {#if activeStep.isCompletion}
            <a
              class="min-h-7 rounded bg-white px-2 py-1 font-medium text-blue-700 focus-visible:outline-2 focus-visible:outline-white"
              href="https://orvo.sh"
              target="_blank"
              rel="noreferrer">Try Orvo</a
            >
            <button
              type="button"
              class="min-h-7 rounded px-1 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-white"
              onclick={dismiss}>Explore</button
            >
            <button
              type="button"
              class="min-h-7 rounded px-1 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-white"
              onclick={restart}>Restart</button
            >
          {:else if activeStep.key === "comparison"}
            <button
              type="button"
              class="min-h-7 rounded px-1 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-white"
              onclick={() =>
                firstVisible(
                  'section[aria-label="Explore telemetry"] a[href*="trace.status"]',
                )?.scrollIntoView({ block: "center" })}
              >Show error traces</button
            >
          {/if}
        </div>
      {/if}
      <span
        aria-hidden="true"
        class="bg-primary pointer-events-none absolute size-2 rotate-45"
        style:left={coords.side === "top" || coords.side === "bottom"
          ? `${(coords.arrowX ?? 24) - 4}px`
          : coords.side === "right"
            ? "-4px"
            : undefined}
        style:right={coords.side === "left" ? "-4px" : undefined}
        style:top={coords.side === "left" || coords.side === "right"
          ? `${(coords.arrowY ?? 18) - 4}px`
          : coords.side === "bottom"
            ? "-4px"
            : undefined}
        style:bottom={coords.side === "top" ? "-4px" : undefined}
      ></span>
    </div>
  {/if}
  {#if !activeStep || !coords.visible}
    <button
      type="button"
      data-testid="show-demo-guide"
      aria-label="Restart demo guide"
      onclick={restart}
      class="border-border bg-card/95 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring fixed right-3 bottom-3 z-40 inline-flex h-8 items-center gap-1 rounded-md border px-2 text-[11px] font-medium shadow-xs backdrop-blur-xs transition-colors focus-visible:ring-2 focus-visible:outline-none"
    >
      <IconRotateClockwise class="size-3" />
      <span>Guide</span>
    </button>
  {/if}
</div>
