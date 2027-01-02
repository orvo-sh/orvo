<script lang="ts">
  import { goto, invalidate } from "$app/navigation";
  import { page } from "$app/state";
  import { track } from "@repo/analytics";
  import { searchAppQuery } from "$lib/api/app-search.remote";
  import {
    completeScoutNavigation,
    resolveScoutNavigation,
  } from "$lib/api/scout-navigation.remote";
  import {
    getNavigationPages,
    rankNavigationMatch,
    scoutSuggestions,
  } from "$lib/navigation/catalog";
  import { Button, buttonVariants } from "@repo/components/ui/button";
  import * as Command from "@repo/components/ui/command";
  import * as Dialog from "@repo/components/ui/dialog";
  import { Kbd } from "@repo/components/ui/kbd";
  import { Spinner } from "@repo/components/ui/spinner";
  import { toast } from "@repo/components/ui/sonner";
  import {
    IconChevronRight,
    IconLayoutGrid,
    IconSearch,
    IconSettings,
    IconSparkle,
  } from "@tabler/icons-svelte";
  import type { generateAppNavigationGroups } from "./app-sidebar-navigation-groups";

  let {
    appId,
    navigationGroups,
    dashboards,
    available,
  }: {
    appId: string;
    navigationGroups: ReturnType<typeof generateAppNavigationGroups>;
    dashboards: { id: string; name: string }[];
    available: boolean;
  } = $props();

  let trigger = $state<HTMLButtonElement | null>(null);
  let panel = $state<HTMLElement | null>(null);
  let searchInput = $state<HTMLInputElement | null>(null);
  let anchor = $state<DOMRect>();
  let closingHeight = $state<number>();
  let open = $state(false);
  let term = $state("");
  let scoutSuggestion = $state<string>(scoutSuggestions[0]);
  let lastSearch = $state<{
    appId: string;
    query: string;
    result: Awaited<
      ReturnType<ReturnType<typeof searchAppQuery>["run"]>
    > | null;
  }>();
  let searchPending = $state(false);
  let navigating = $state(false);
  let scoutChoices = $state<{
    id: string;
    query: string;
    items: { href: string; label: string }[];
  }>();

  const scoutText = $derived(term.trim() || scoutSuggestion);
  const results = $derived.by(() => {
    const currentSearch =
      term.trim() && lastSearch?.appId === appId ? lastSearch : undefined;
    const query = currentSearch?.query ?? "";
    const searchResult = currentSearch?.result;
    const base = `/a/${appId}`;
    const icons = new Map(
      navigationGroups.flatMap(({ items }) =>
        items.map((item) => [item.href, item.icon] as const),
      ),
    );
    const pages = getNavigationPages(page.data).map(
      ({ path, label, aliases }) => ({
        href: `${base}/${path}`,
        label,
        breadcrumb: path.startsWith("settings/") ? "Settings" : "",
        detail: "",
        icon: path.startsWith("settings")
          ? IconSettings
          : icons.get(`${base}/${path}`),
        rank: query ? rankNavigationMatch(query, [label, ...aliases]) : 0,
      }),
    );
    if (!query) return pages.slice(0, 5);

    const candidates = [
      ...pages,
      ...dashboards.map(({ id, name }) => ({
        href: `${base}/dashboards/${encodeURIComponent(id)}`,
        label: name,
        breadcrumb: "",
        detail: "Dashboard",
        icon: IconLayoutGrid,
        rank: rankNavigationMatch(query, [name]),
      })),
      ...(searchResult?.success
        ? searchResult.data.groups.flatMap((group) =>
            group.items.map((item) => ({
              href: `${base}/${group.route}/${encodeURIComponent(item.id)}`,
              label: item.name,
              breadcrumb: "",
              detail:
                "detail" in item && typeof item.detail === "string"
                  ? item.detail
                  : group.label,
              icon: icons.get(`${base}/${group.route}`),
              rank: Math.max(
                55,
                rankNavigationMatch(query, [
                  item.name,
                  "detail" in item && typeof item.detail === "string"
                    ? item.detail
                    : "",
                ]),
              ),
            })),
          )
        : []),
    ];
    return candidates
      .filter(({ rank }) => rank > 0)
      .sort((a, b) => b.rank - a.rank || a.label.localeCompare(b.label))
      .slice(0, 5);
  });

  const setOpen = (next: boolean) => {
    if (next) {
      if (!trigger || !available || navigating) return;
      anchor = trigger.getBoundingClientRect();
      term = "";
      lastSearch = undefined;
      scoutChoices = undefined;
      scoutSuggestion =
        scoutSuggestions[Math.floor(Math.random() * scoutSuggestions.length)]!;
    } else if (open && panel) {
      closingHeight = panel.getBoundingClientRect().height;
    }
    open = next;
  };

  const navigateWithScout = async (
    text: string,
    choice?: { href: string; id: string },
  ) => {
    if (navigating) return;
    const sourceAppId = appId;
    const currentChoices = scoutChoices;
    setOpen(false);
    navigating = true;

    const reopen = (message?: string) => {
      navigating = false;
      if (appId !== sourceAppId) return;
      setOpen(true);
      term = text;
      if (choice) scoutChoices = currentChoices;
      if (message) toast.error(message);
    };

    try {
      const result = choice
        ? ({ success: true, data: { kind: "destination", ...choice } } as const)
        : await resolveScoutNavigation({
            text,
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
            currentHref: page.url.pathname + page.url.search + page.url.hash,
          });
      if (!result.success) return reopen(result.error);
      if (appId !== sourceAppId) return;

      if (result.data.kind === "choices") {
        reopen();
        scoutChoices = {
          id: result.data.id,
          query: text,
          items: result.data.choices,
        };
        return;
      }

      const { href, id } = result.data;
      const expected = new URL(href, page.url);
      // Scout returns an app-relative destination, checked against the arrived URL below.
      // eslint-disable-next-line svelte/no-navigation-without-resolve
      await goto(href);
      const arrived = page.url;
      if (
        page.status >= 400 ||
        arrived.pathname !== expected.pathname ||
        [...new Set(expected.searchParams.keys())].some(
          (key) =>
            JSON.stringify(arrived.searchParams.getAll(key)) !==
            JSON.stringify(expected.searchParams.getAll(key)),
        )
      ) {
        return reopen(
          "The destination did not load with the requested filters.",
        );
      }

      const receipt = { id, href };
      const completed = await completeScoutNavigation(receipt)
        .catch(() => completeScoutNavigation(receipt))
        .catch(() => null);
      if (!completed?.success) {
        toast.error("Scout opened the page but couldn’t record usage.");
        return;
      }
      track("scout_completed", { surface: "navigation" });
      void invalidate("app:scout-usage");
    } catch {
      reopen("Scout couldn’t open that view. Try again.");
    } finally {
      navigating = false;
    }
  };

  $effect(() => {
    if (!available) setOpen(false);
  });

  $effect(() => {
    const query = term.trim();
    const currentAppId = appId;
    if (!open || !currentAppId || !query) return;

    let active = true;
    let loadingTimer: number | undefined;
    const timer = window.setTimeout(async () => {
      loadingTimer = window.setTimeout(() => {
        searchPending = true;
      }, 50);
      const result = await searchAppQuery({ term: query })
        .run()
        .catch(() => null);
      window.clearTimeout(loadingTimer);
      if (!active) return;
      searchPending = false;
      lastSearch = { appId: currentAppId, query, result };
      if (!result?.success) {
        toast.error("App records couldn’t be searched.", {
          id: "find-app-search",
        });
      }
    }, 180);

    return () => {
      active = false;
      window.clearTimeout(timer);
      window.clearTimeout(loadingTimer);
      searchPending = false;
    };
  });

  const handleShortcut = (event: KeyboardEvent) => {
    if (
      open ||
      navigating ||
      !available ||
      event.key.toLowerCase() !== "f" ||
      event.defaultPrevented ||
      event.repeat ||
      event.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      (event.target instanceof Element &&
        event.target.closest(
          "input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='textbox'], [role='menu'], [role='dialog'], [role='alertdialog']",
        )) ||
      document.querySelector("[aria-modal='true'][data-state='open']")
    )
      return;

    event.preventDefault();
    setOpen(true);
  };
</script>

<svelte:window onkeydown={handleShortcut} />

<Dialog.Root {open} onOpenChange={setOpen}>
  <Dialog.Trigger
    bind:ref={trigger}
    class={buttonVariants({
      variant: "outline",
      class: `mx-0.5 hidden h-9 cursor-text justify-start gap-2 font-normal text-muted-foreground transition-none not-disabled:inset-shadow-none hover:bg-card hover:text-muted-foreground disabled:bg-card aria-expanded:bg-card aria-expanded:text-muted-foreground md:inline-flex dark:bg-card dark:hover:bg-card dark:disabled:bg-card ${panel ? "opacity-0" : ""}`,
    })}
    aria-keyshortcuts="F"
    disabled={navigating}
    aria-busy={navigating || undefined}
  >
    {#if navigating}
      <Spinner data-slot="button-icon" class="size-4" aria-hidden="true" />
    {:else}
      <IconSearch data-slot="button-icon" aria-hidden="true" />
    {/if}
    <span>{navigating ? "Navigating…" : "Find"}</span>
    <Kbd class="ml-auto" aria-hidden="true">F</Kbd>
  </Dialog.Trigger>

  <Dialog.Content
    bind:ref={panel}
    showCloseButton={false}
    class="sidebar-find-panel flex max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-clip rounded-lg border border-input bg-card p-0 shadow-lg ring-0 sm:max-w-none"
    onOpenAutoFocus={(event) => {
      if (!searchInput) return;
      event.preventDefault();
      searchInput.focus({ preventScroll: true });
    }}
    style={anchor &&
      `--find-top: ${anchor.top}px; --find-left: ${anchor.left}px; --find-trigger-width: ${anchor.width}px; --find-trigger-height: ${anchor.height}px; --find-closing-height: ${closingHeight ?? anchor.height}px;`}
  >
    <Dialog.Title class="sr-only">Find</Dialog.Title>
    <Dialog.Description class="sr-only">
      Search pages and records in this app.
    </Dialog.Description>

    <Command.Root
      label="Find in this app"
      shouldFilter={false}
      class="sidebar-find-command h-auto min-h-0 shrink-0 rounded-none! bg-transparent p-0"
    >
      <div
        class="sidebar-find-field relative flex shrink-0 items-center gap-2 border-b border-input px-2.5"
      >
        <Command.Input
          bind:ref={searchInput}
          aria-label="Find in this app"
          placeholder="Find"
          bind:value={term}
          maxlength={120}
          loading={searchPending}
          aria-busy={searchPending || undefined}
        />
        <Dialog.Close>
          {#snippet child({ props })}
            <Button
              {...props}
              variant="ghost"
              size="sm"
              class="sidebar-find-close h-auto p-0"
              aria-label="Close Find"
            >
              <Kbd aria-hidden="true">Esc</Kbd>
            </Button>
          {/snippet}
        </Dialog.Close>
        <Kbd class="sidebar-find-opening-key" aria-hidden="true">F</Kbd>
        {#if !open && term}
          <span class="sidebar-find-closing-placeholder" aria-hidden="true"
            >Find</span
          >
        {/if}
      </div>

      <Command.List class="sidebar-find-results min-h-0 p-1">
        {#if scoutChoices?.query === term.trim()}
          {@const { id, query, items } = scoutChoices}
          <Command.Group heading="Choose a match">
            {#each items as { href, label } (href)}
              <Command.Item
                value={href}
                class="h-8 cursor-pointer"
                onSelect={() => void navigateWithScout(query, { id, href })}
              >
                <IconSparkle aria-hidden="true" />
                <span class="min-w-0 truncate">{label}</span>
              </Command.Item>
            {/each}
          </Command.Group>
        {:else}
          {#each results as { href, label, breadcrumb, detail, icon: Icon } (href)}
            <Command.LinkItem
              {href}
              value={href}
              class="h-8 cursor-pointer"
              onSelect={() => setOpen(false)}
            >
              {#if Icon}<Icon aria-hidden="true" />{/if}
              <span class="flex min-w-0 flex-1 items-center gap-1.5">
                {#if breadcrumb}
                  <span class="shrink-0 text-muted-foreground"
                    >{breadcrumb}</span
                  >
                  <IconChevronRight
                    class="size-3 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                {/if}
                <span class="truncate">{label}</span>
              </span>
              {#if detail}<span
                  class="max-w-[40%] truncate text-xs text-muted-foreground"
                  >{detail}
                </span>{/if}
            </Command.LinkItem>
          {/each}
        {/if}
        {#if page.data.capabilities.scout}
          <Command.Item
            value="scout-navigation"
            class="h-8 cursor-pointer"
            aria-label={`Run Scout for ${scoutText}`}
            onSelect={() => void navigateWithScout(scoutText)}
          >
            <span
              class="scout-find-sparkle block size-4 shrink-0"
              aria-hidden="true"
            ></span>
            <span class="min-w-0 truncate"
              ><span class="text-muted-foreground">“</span>{scoutText}<span
                class="text-muted-foreground">”</span
              ></span
            >
          </Command.Item>{/if}
      </Command.List>
    </Command.Root>
  </Dialog.Content>
</Dialog.Root>

<style>
  /* The rotating rainbow from the original alert Scout prompt. */
  @property --scout-find-angle {
    syntax: "<angle>";
    initial-value: 0deg;
    inherits: false;
  }

  .scout-find-sparkle {
    background: conic-gradient(
      from var(--scout-find-angle),
      #60a5fa,
      #22d3ee,
      #4ade80,
      #facc15,
      #fb923c,
      #f472b6,
      #a78bfa,
      #60a5fa
    );
    /* Match Tabler's Scout sparkle; the gradient colors the stroke, not the surrounding row. */
    mask: center / contain no-repeat
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M21 12c-6.597 0 -9 2.403 -9 9c0 -6.597 -2.403 -9 -9 -9c6.597 0 9 -2.403 9 -9c0 6.597 2.403 9 9 9' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  }

  @media (prefers-reduced-motion: no-preference) {
    .scout-find-sparkle {
      animation: scout-find-spin 2s linear infinite;
    }
  }

  @media (forced-colors: active) {
    .scout-find-sparkle {
      forced-color-adjust: none;
      background: CanvasText;
    }
  }

  @keyframes scout-find-spin {
    to {
      --scout-find-angle: 360deg;
    }
  }

  :global(.sidebar-find-panel) {
    --find-width: min(24rem, calc(100vw - var(--find-left) - 1rem));
    --find-height: min(26rem, calc(100dvh - var(--find-top) - 1rem));
    --find-ease-out: cubic-bezier(0.23, 1, 0.32, 1);

    top: var(--find-top);
    left: var(--find-left);
    width: var(--find-width);
    max-height: var(--find-height);
  }

  :global(.sidebar-find-field) {
    height: calc(var(--find-trigger-height) - 1px);
  }

  :global(.sidebar-find-command) {
    width: calc(var(--find-width) - 2px);
    max-height: calc(var(--find-height) - 2px);
  }

  :global(.sidebar-find-results) {
    height: min(
      12.5rem,
      max(0px, calc(var(--find-height) - var(--find-trigger-height)))
    );
  }

  :global(.sidebar-find-closing-placeholder) {
    position: absolute;
    inset-inline-start: 2.125rem;
    color: var(--muted-foreground);
    pointer-events: none;
    opacity: 0;
  }

  :global(.sidebar-find-field [data-slot="command-input-wrapper"]) {
    flex: 1;
    min-width: 0;
    padding: 0;
  }

  :global(.sidebar-find-field [data-slot="input-group"]) {
    gap: 0.5rem;
    border: 0;
    background: transparent;
    box-shadow: none;
  }

  :global(.sidebar-find-field [data-slot="input-group-addon"]) {
    padding-inline-start: 0;
  }

  :global(.sidebar-find-field [data-slot="input-group-addon"] svg) {
    opacity: 0.8;
  }

  :global(.sidebar-find-field [data-slot="command-input"]) {
    padding-inline: 0;
  }

  :global(.sidebar-find-opening-key) {
    position: absolute;
    left: calc(var(--find-trigger-width) - 0.75rem);
    transform: translateX(-100%);
    opacity: 0;
  }

  @media (prefers-reduced-motion: no-preference) {
    :global(.sidebar-find-panel[data-state="open"]) {
      animation:
        grow-find-width 220ms cubic-bezier(0.33, 0.2, 0.67, 0.8) backwards,
        grow-find-height 200ms var(--find-ease-out) backwards;
    }

    :global(.sidebar-find-panel[data-state="closed"]) {
      animation: collapse-find 150ms var(--find-ease-out) both;
    }

    :global(.sidebar-find-panel[data-state="closed"] .sidebar-find-opening-key),
    :global(
      .sidebar-find-panel[data-state="closed"] .sidebar-find-closing-placeholder
    ) {
      animation: reveal-key 100ms var(--find-ease-out) 40ms both;
    }

    :global(.sidebar-find-panel[data-state="closed"] .sidebar-find-close),
    :global(
      .sidebar-find-panel[data-state="closed"] input:not(:placeholder-shown)
    ) {
      animation: reveal-key 90ms var(--find-ease-out) reverse both;
    }

    :global(.sidebar-find-panel[data-state="open"] .sidebar-find-close) {
      animation: reveal-key 120ms var(--find-ease-out) 60ms both;
    }

    :global(.sidebar-find-panel[data-state="open"] .sidebar-find-opening-key) {
      animation: reveal-key 90ms var(--find-ease-out) reverse both;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    :global(.sidebar-find-panel) {
      animation: none;
    }
  }

  @keyframes grow-find-width {
    from {
      width: var(--find-trigger-width);
    }
  }

  @keyframes grow-find-height {
    from {
      max-height: var(--find-trigger-height);
      box-shadow: none;
    }
  }

  @keyframes collapse-find {
    from {
      max-height: var(--find-closing-height);
    }
    to {
      width: var(--find-trigger-width);
      max-height: var(--find-trigger-height);
      box-shadow: none;
    }
  }

  @keyframes reveal-key {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }
</style>
