<script lang="ts">
  import { onMount, tick } from "svelte";
  import { Button } from "@repo/components/ui/button";
  import {
    IconChevronDown,
    IconChevronRight,
    IconCheck,
    IconRotateClockwise,
  } from "@tabler/icons-svelte";
  import { afterNavigate, goto } from "./stubs/app-navigation";
  import { page, DEFAULT_PATH } from "./stubs/app-state.svelte";
  import { buildCorrelatedLogHref } from "./fixtures/demo-data";

  const key = "orvo-demo-incident-v1";
  const traceId = "8f3a9c2e7b104d65a1f092bc4e836d70";
  const release = "/a/app_orvo/deployments/dep_v2_14_3";
  const trace = `/a/app_orvo/traces/${traceId}`;
  const read = () => {
    try {
      return JSON.parse(sessionStorage.getItem(key) ?? "{}");
    } catch {
      return {};
    }
  };
  const stored = read();
  let expanded = $state(stored.expanded !== false);
  let started = $state(Boolean(stored.started));
  let evidence = $state<string[]>(
    Array.isArray(stored.evidence)
      ? stored.evidence.filter((v: string) =>
          ["release", "pool", "log"].includes(v),
        )
      : [],
  );
  let saved = $state(
    typeof stored.saved === "string" && stored.saved.startsWith("/a/app_orvo/")
      ? stored.saved
      : release,
  );
  let hint = $state("");
  let root: HTMLElement;
  const href = $derived(page.url.pathname + page.url.search);
  const inCase = $derived(
    page.url.pathname === release ||
      page.url.pathname === trace ||
      (page.url.pathname.endsWith("/logs") &&
        page.url.searchParams.getAll("filter").some((raw) => {
          try {
            const f = JSON.parse(raw);
            return (
              ["trace_id", "trace.id"].includes(f.attribute) &&
              f.value === traceId &&
              f.operator === "eq"
            );
          } catch {
            return false;
          }
        })),
  );
  const moment = $derived(
    page.url.pathname === release
      ? "compare"
      : page.url.pathname === trace ||
          (inCase && page.url.pathname.endsWith("/logs"))
        ? "inspect"
        : "orient",
  );
  const complete = $derived(
    ["release", "pool", "log"].every((v) => evidence.includes(v)),
  );
  const task = $derived(
    complete
      ? "Review the finding"
      : moment === "compare"
        ? "Did errors, latency or traffic change?"
        : moment === "inspect"
          ? page.url.pathname.endsWith("/logs")
            ? "Does the log match this request?"
            : "Where did this request wait?"
          : "Investigate checkout failures",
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
      sessionStorage.setItem(
        key,
        JSON.stringify({ expanded, started, evidence, saved }),
      );
    } catch {
      /* Storage is optional. */
    }
  });

  $effect(() => {
    void href;
    hint = "";
  });

  const navigate = async (target: string) => {
    started = true;
    await goto(target);
    if (window.innerWidth < 1024) expanded = false;
    await tick();
    const heading = document.querySelector<HTMLElement>("h1");
    heading?.setAttribute("tabindex", "-1");
    heading?.focus({ preventScroll: true });
  };
  const restart = async () => {
    evidence = [];
    started = false;
    saved = release;
    expanded = true;
    hint = "";
    await goto(DEFAULT_PATH, { state: {} });
    await tick();
    root.querySelector<HTMLElement>("[data-demo-start]")?.focus();
  };
  const showMe = () => {
    const selector =
      moment === "compare"
        ? 'section[aria-label="Performance comparison"]'
        : page.url.pathname.endsWith("/logs")
          ? '[data-log-id="cartlane-003"]'
          : page.url.searchParams.get("span") === "pool"
            ? "[data-demo-correlated-logs]"
            : '[data-span-id="pool"]';
    const target = [...document.querySelectorAll<HTMLElement>(selector)].find(
      (el) => el.getBoundingClientRect().width > 0,
    );
    if (!target) {
      hint = "Return to the investigation to see this control.";
      return;
    }
    target.scrollIntoView({
      block: "center",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
    if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
    target.classList.add("demo-requested-target");
    setTimeout(() => target.classList.remove("demo-requested-target"), 2400);
    hint =
      moment === "compare"
        ? "Compare the before and after values in Performance comparison."
        : page.url.pathname.endsWith("/logs")
          ? "Open the payments-service timeout event."
          : page.url.searchParams.get("span") === "pool"
            ? "Use Correlated logs to carry this trace ID and time range."
            : "Inspect postgres.pool.acquire in the waterfall.";
  };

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
            observe("release");
          if (
            el.matches('[data-testid="span-detail-panel"]') &&
            page.url.pathname === trace &&
            page.url.searchParams.get("span") === "pool"
          )
            observe("pool");
          if (
            el.matches('[data-testid="log-detail-panel"]') &&
            inCase &&
            page.url.searchParams.get("log") === "cartlane-003"
          )
            observe("log");
        }
      },
      { threshold: [0.3] },
    );
    const scan = () => {
      for (const el of document.querySelectorAll(
        'section[aria-label="Performance comparison"], [data-testid="span-detail-panel"], [data-testid="log-detail-panel"]',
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

<aside
  bind:this={root}
  class="incident-brief"
  class:collapsed={!expanded}
  aria-label="Incident brief"
  data-testid="incident-brief"
>
  <div class="brief-toggle">
    <Button
      variant="ghost"
      class="brief-toggle-button"
      aria-expanded={expanded}
      aria-controls="incident-brief-content"
      onclick={() => {
        expanded = !expanded;
        if (expanded) root.scrollTop = 0;
      }}
    >
      {#if expanded}<IconChevronDown size={16} />{:else}<IconChevronRight
          size={16}
        />{/if}
      <span>Incident brief</span><span class="brief-toggle-status"
        >{expanded ? "Collapse" : started ? "Resume" : "Open"}</span
      >
    </Button>
    {#if !expanded}<span class="brief-current">{task}</span>{/if}
  </div>
  {#if expanded}
    <div id="incident-brief-content" class="brief-content">
      <div class="brief-intro">
        <h2>Checkout failures after a release</h2>
        <p class="brief-dataset">Recorded synthetic incident</p>
        {#if !started}
          <p>
            Cartlane is a sample shopping app. Checkout calls payments,
            inventory and shipping.
          </p>
          <p>
            Checkout errors rose after the payments-service <strong
              >v2.14.3</strong
            > deployment.
          </p>
        {/if}
      </div>
      {#if !started}
        <h3>What is failing, and where does the request spend its time?</h3>
        <Button class="w-full" data-demo-start onclick={() => navigate(release)}
          >Investigate checkout failures</Button
        >
        <Button
          variant="ghost"
          class="w-full"
          onclick={() => {
            expanded = false;
          }}>Explore on my own</Button
        >
      {:else}
        {#if complete}
          <section class="brief-finding" aria-label="Investigation finding">
            <h3>This request failed waiting for a database connection</h3>
            <p>
              The regression follows the deployment. These records establish
              correlation, not that the release caused it.
            </p>
            <a href="/a/app_orvo/traces">Explore related traces</a><Button
              class="w-full"
              href="https://orvo.sh"
              target="_blank"
              rel="noopener noreferrer">Try Orvo</Button
            >
          </section>
        {/if}
        <nav class="brief-milestones" aria-label="Investigation milestones">
          <button
            aria-current={moment === "compare" ? "step" : undefined}
            onclick={() => navigate(release)}
            >{#if evidence.includes("release")}<IconCheck
                size={15}
              />{:else}<IconChevronRight size={15} />{/if}Compare the release</button
          >
          <button
            aria-current={moment === "inspect" ? "step" : undefined}
            onclick={() => navigate(trace)}
            >{#if evidence.includes("pool")}<IconCheck
                size={15}
              />{:else}<IconChevronRight size={15} />{/if}Inspect a failed
            request</button
          >
          <button
            disabled={!evidence.includes("pool")}
            onclick={() => navigate(buildCorrelatedLogHref(traceId))}
            >{#if evidence.includes("log")}<IconCheck
                size={15}
              />{:else}<IconChevronRight size={15} />{/if}Correlate the logs</button
          >
        </nav>
        {#if !inCase}
          <div class="brief-task">
            <h3>Your investigation is saved</h3>
            <p>
              Explore any sample view, then return with your filters and
              selected span intact.
            </p>
            <Button class="w-full" onclick={() => navigate(saved)}
              >Return to investigation</Button
            >
          </div>
        {:else if !complete}
          <div class="brief-task">
            <h3>{task}</h3>
            {#if moment === "compare"}
              <p>
                Compare the release’s before and after windows. Deployment
                completed describes the rollout, not service health.
              </p>
              <Button class="w-full" onclick={() => navigate(trace)}
                >Show a failed checkout</Button
              >
              <p class="brief-caption">
                Selected because this production checkout failed after v2.14.3
                and includes matching spans and logs.
              </p>
              <a
                href={"/a/app_orvo/traces?" +
                  new URLSearchParams({
                    filter: JSON.stringify({
                      attribute: "trace.status",
                      operator: "eq",
                      value: "error",
                    }),
                  })}>Explore all error traces</a
              >
            {:else if page.url.pathname === trace}
              <p>
                Inspect the waterfall and select a span. Use its Correlated logs
                action to follow this same request.
              </p>
            {:else}
              <p>
                The trace ID and a narrow request time range are already set.
                Open an event to inspect its message and attributes.
              </p>
              <a href={`${trace}?span=pool`}>Return to the selected span</a>
            {/if}
            <Button variant="outline" size="sm" onclick={showMe}>Show me</Button
            >
            {#if hint}<p class="brief-caption" role="status">{hint}</p>{/if}
          </div>
        {/if}
        <section
          class="brief-evidence"
          aria-label="Observed evidence"
          aria-live="polite"
        >
          <h3>Observed evidence <span>{evidence.length}/3</span></h3>
          {#if evidence.length === 0}<p>
              Facts collect here as you inspect the release, span and log.
            </p>{/if}
          {#if evidence.includes("release")}<a href={release}
              ><IconCheck size={15} /><span
                >After v2.14.3: errors 0.42% → 2.38%; p95 192 → 418ms.</span
              ></a
            >{/if}
          {#if evidence.includes("pool")}<a href={`${trace}?span=pool`}
              ><IconCheck size={15} /><span
                >Pool acquire: 1.80s waiting; 20 active connections, 0 idle.</span
              ></a
            >{/if}
          {#if evidence.includes("log")}<a
              href={buildCorrelatedLogHref(traceId, "cartlane-003")}
              ><IconCheck size={15} /><span
                >Matching payments log: connection acquisition timed out after
                1800ms.</span
              ></a
            >{/if}
        </section>
        <Button variant="ghost" size="sm" onclick={restart}
          ><IconRotateClockwise size={14} />Restart investigation</Button
        >
      {/if}
      <p class="brief-footnote">
        Local sample data · no live connection<br />Scout is unavailable in this
        demo.
      </p>
    </div>
  {/if}
</aside>
