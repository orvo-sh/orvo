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

  const DISMISSED_KEY = "orvo-demo-coachmark-dismissed";
  const PROGRESS_KEY = "orvo-demo-coachmark-progress";

  const readStoredFlag = (key: string) => {
    try {
      return typeof sessionStorage !== "undefined" && sessionStorage.getItem(key) === "1";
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
  let poolInspected = $state(readStoredFlag(`${PROGRESS_KEY}:pool`));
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
    poolInspected = false;
    scrolledKeys.clear();
    writeStoredFlag(DISMISSED_KEY, false);
    writeStoredFlag(`${PROGRESS_KEY}:done`, false);
    writeStoredFlag(`${PROGRESS_KEY}:pool`, false);
    void goto(DEFAULT_PATH, { state: {} });
    domRevision += 1;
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
        return ["trace_id", "trace.id"].includes(filter.attribute) &&
          filter.operator === "eq" && filter.value === "cartlane-checkout";
      } catch { return false; }
    });

  $effect(() => {
    const pathname = page.url.pathname;
    const span = page.url.searchParams.get("span");
    if (
      pathname.endsWith("/traces/cartlane-checkout") &&
      span === "pool" &&
      !poolInspected
    ) {
      poolInspected = true;
      writeStoredFlag(`${PROGRESS_KEY}:pool`, true);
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
    const step = (key: string, number: string, text: string, selector: string,
      side: Side = "bottom", noAutoScroll = false): StepCandidate => ({
        key, step: number, text, preferredSide: side, noAutoScroll,
        findTarget: () => firstVisible(selector),
      });
    const logsLink = 'a[href="/a/app_orvo/logs"]';
    const closeSpan = '[data-slot="sheet-content"] button[aria-label^="Close"]';
    const errorTraces = 'section[aria-label="Explore telemetry"] a[href*="trace.status"]';

    if (section === "overview") {
      const popup = '[aria-label="Deployment details"] a[href$="dep_v2_14_3"]';
      if (firstVisible(popup)) return step("release-popup", "1/4",
        "Open v2.14.3 to compare the release.", popup, "top", true);
      return { ...step("release-pin", "1/4",
        "Checkout errors rose. Inspect deployment v2.14.3.",
        '[aria-label="Inspect deployment v2.14.3"]', "top"),
        measureEl: (el) => el.firstElementChild instanceof HTMLElement ? el.firstElementChild : el };
    }
    if (section === "deployments" && !id) return step("release-row", "1/4",
      "Open deployment v2.14.3.",
      '[data-slot="sidebar-inset"] a[href$="/deployments/dep_v2_14_3"]');
    if (section === "deployments" && id === "dep_v2_14_3") {
      if (mobile && !isInViewport(firstVisible(errorTraces), 36))
        return step("comparison", "2/4", "Errors rose after this release. Compare the charts, then scroll to Error traces.",
          'section[aria-label="Performance comparison"] h2', "top", true);
      return step("error-traces", "2/4", "Inspect failed requests from v2.14.3.", errorTraces, "top", mobile);
    }
    if (section === "traces") {
      if (id && id !== "cartlane-checkout") return null;
      if (!poolInspected) return id
        ? { ...step("pool", "3/4", "Select the 1.80s database connection wait.", '[data-span-id="pool"]'),
            measureEl: (el) => el.firstElementChild instanceof HTMLElement ? el.firstElementChild : el }
        : step("checkout", "3/4", "Open the failed POST /v1/checkout trace.", '[data-trace-id="cartlane-checkout"]');
      if (firstVisible(closeSpan)) return step("close-span", "4/4",
        "The pool timed out. Close details to follow its logs.", closeSpan);
      if (firstVisible(logsLink)) return step("logs-nav", "4/4", "Open Logs to follow this request.", logsLink, "right");
      return id
        ? step("back", "4/4", "Return to Traces to open navigation.", 'a[aria-label="Back to traces"]')
        : step("menu", "4/4", "Open navigation, then Logs.", '[data-sidebar="trigger"]');
    }
    if (section !== "logs" || !poolInspected) return null;
    if (hasTraceIdFilter(params) && params.get("log") === "cartlane-003") {
      const evidence = step("confirmed", "4/4",
        "Pool timeout confirmed: 20 active connections, none idle. Explore freely.",
        '[data-testid="log-detail-panel"] > section:first-child', mobile ? "bottom" : "left", true);
      evidence.isCompletion = true;
      return evidence;
    }
    if (hasTraceIdFilter(params)) return step("timeout-log", "4/4",
      "Open the payments-service pool timeout log.", '[data-log-id="cartlane-003"]');
    // Let the product's own filter picker teach attribute → operator → value.
    if (document.querySelector('[data-testid="logs-toolbar"] .rounded-b-none')) return null;
    return step("filter", "4/4", "Filter by Trace ID = cartlane-checkout.",
      '[data-testid="logs-toolbar"] > div:first-child', "bottom");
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

    const anchorEl = candidate.measureEl ? candidate.measureEl(rawTarget) : rawTarget;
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
    const gap = 10;
    const tipRect = tooltipEl.getBoundingClientRect();
    const tipW = tipRect.width || Math.min(280, vw - 24);
    const tipH = tipRect.height || 72;

    const visLeft = Math.max(margin, rect.left);
    const visRight = Math.min(vw - margin, rect.right);
    const anchorX =
      visRight >= visLeft ? (visLeft + visRight) / 2 : rect.left + rect.width / 2;
    const visTop = Math.max(margin, rect.top);
    const visBottom = Math.min(vh - margin, rect.bottom);
    const anchorY =
      visBottom >= visTop ? (visTop + visBottom) / 2 : rect.top + rect.height / 2;

    const space: Record<Side, number> = {
      top: rect.top - margin - gap,
      bottom: vh - rect.bottom - margin - gap,
      left: rect.left - margin - gap,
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

    const side =
      fallbacks[candidate.preferredSide].find(fits) ??
      (space.bottom >= space.top ? "bottom" : "top");

    let x = 0;
    let y = 0;

    if (side === "top") {
      x = Math.min(
        Math.max(margin, anchorX - tipW / 2),
        Math.max(margin, vw - tipW - margin),
      );
      y = Math.max(margin, rect.top - gap - tipH);
    } else if (side === "bottom") {
      x = Math.min(
        Math.max(margin, anchorX - tipW / 2),
        Math.max(margin, vw - tipW - margin),
      );
      y = Math.min(Math.max(margin, vh - tipH - margin), rect.bottom + gap);
    } else if (side === "right") {
      x = Math.min(Math.max(margin, vw - tipW - margin), rect.right + gap);
      y = Math.min(
        Math.max(margin, anchorY - tipH / 2),
        Math.max(margin, vh - tipH - margin),
      );
    } else {
      x = Math.max(margin, rect.left - gap - tipW);
      y = Math.min(
        Math.max(margin, anchorY - tipH / 2),
        Math.max(margin, vh - tipH - margin),
      );
    }

    const arrowPad = 14;
    const arrowX =
      side === "top" || side === "bottom"
        ? Math.min(Math.max(arrowPad, anchorX - x), Math.max(arrowPad, tipW - arrowPad))
        : null;
    const arrowY =
      side === "left" || side === "right"
        ? Math.min(Math.max(arrowPad, anchorY - y), Math.max(arrowPad, tipH - arrowPad))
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
    let layoutRaf = 0;
    let domRaf = 0;

    const scheduleLayoutOnly = () => {
      if (layoutRaf) return;
      layoutRaf = requestAnimationFrame(() => {
        layoutRaf = 0;
        if (
          window.innerWidth < 768 &&
          page.url.pathname.includes("/deployments/")
        ) {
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
      window.removeEventListener("scroll", scheduleLayoutOnly, { capture: true });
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
      data-side={coords.side}
      class="fixed top-0 left-0 z-[60] w-[min(280px,calc(100vw-24px))] rounded-lg bg-primary px-3.5 py-3 text-xs text-primary-foreground shadow-md transition-opacity duration-150 select-none"
      class:opacity-100={coords.visible && coords.targetKey === activeStep.key}
      class:opacity-0={!coords.visible || coords.targetKey !== activeStep.key}
      class:pointer-events-auto={coords.visible && coords.targetKey === activeStep.key}
      class:pointer-events-none={!coords.visible || coords.targetKey !== activeStep.key}
      style:transform={`translate3d(${coords.x}px, ${coords.y}px, 0)`}
    >
      <div class="flex items-start justify-between gap-2.5">
        <div class="min-w-0 flex-1 space-y-1">
          <span
            class="block font-mono text-[11px] leading-none font-medium text-primary-foreground/80 tabular-nums"
          >
            {activeStep.step}
          </span>
          <p aria-live="polite" class="leading-snug font-normal text-primary-foreground">
            {activeStep.text}
          </p>
        </div>
        <button
          type="button"
          aria-label="Dismiss guide"
          data-testid="dismiss-demo-guide"
          class="-mt-0.5 -mr-1 inline-flex size-5 shrink-0 items-center justify-center rounded-sm text-primary-foreground/75 transition-colors hover:bg-white/15 hover:text-primary-foreground focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none"
          onclick={dismiss}
        >
          <IconX class="size-3.5" />
        </button>
      </div>

      <span
        aria-hidden="true"
        class="pointer-events-none absolute size-2 rotate-45 bg-primary"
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
  {:else if dismissed || completed}
    <button
      type="button"
      data-testid="show-demo-guide"
      aria-label="Restart demo guide"
      onclick={restart}
      class="fixed right-3 bottom-3 z-40 inline-flex h-6 items-center gap-1 rounded-md border border-border bg-card/95 px-2 text-[11px] font-medium text-muted-foreground shadow-xs backdrop-blur-xs transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <IconRotateClockwise class="size-3" />
      <span>Guide</span>
    </button>
  {/if}
</div>
