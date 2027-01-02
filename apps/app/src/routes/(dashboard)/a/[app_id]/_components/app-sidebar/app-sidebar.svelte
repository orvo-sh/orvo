<script lang="ts">
  import * as LeftRail from "$lib/left-rail";
  import { page } from "$app/state";
  import { cn } from "@repo/components";
  import * as Sidebar from "@repo/components/ui/sidebar";
  import {
    IconBook2 as BookOpenTextIcon,
    IconSettings as GearSixIcon,
    IconCaretRightFilled,
    IconMessageCircle,
  } from "@tabler/icons-svelte";

  import { generateAppNavigationGroups } from "./app-sidebar-navigation-groups";
  import AppSidebarFind from "./app-sidebar-find.svelte";
  import AppSidebarFeedback from "./app-sidebar-feedback.svelte";
  import AppSidebarOrganizationSwitcher from "./app-sidebar-organization-switcher.svelte";
  import AppSidebarTrialCard from "./app-sidebar-trial-card.svelte";
  import AppSidebarUsageCard from "./app-sidebar-usage-card.svelte";
  import AppSidebarUserNav from "./app-sidebar-user-nav.svelte";

  let {
    organizations,
    activeOrganizationId,
    user,
    billingSummary,
    trialBannerVisible = false,
    footerOnly = false,
    settingsAppId,
  }: {
    organizations: {
      id: string;
      name: string;
    }[];
    activeOrganizationId?: string;
    user: {
      id: string;
      name: string;
      email: string;
      image?: string | null;
    };
    billingSummary: {
      billingPlan: string | null;
      billingStatus: string | null;
      trialStart: Date | string | null;
      trialEnd: Date | string | null;
      includedBytes: number;
      usedBytes: number;
      logsIngestedBytes: number;
      metricsIngestedBytes: number;
      tracesIngestedBytes: number;
      chatUsage: {
        includedCredits: number;
        usedCredits: number;
        remainingCredits: number;
      } | null;
      usagePercent: number;
    } | null;
    trialBannerVisible?: boolean;
    footerOnly?: boolean;
    settingsAppId?: string;
  } = $props();

  type DashboardPageData = {
    currentApp?: {
      id: string;
    };
  };

  const sidebar = Sidebar.useSidebar();
  const leftRail = LeftRail.useLeftRail();

  const currentAppId = $derived(
    (page.data as DashboardPageData | undefined)?.currentApp?.id ?? "",
  );

  const navigationGroups = $derived(
    currentAppId
      ? generateAppNavigationGroups(currentAppId, page.data.dashboards ?? [])
      : [],
  );
  const settingsHref = $derived(
    footerOnly
      ? settingsAppId && `/a/${settingsAppId}/settings`
      : currentAppId
        ? `/a/${currentAppId}/settings`
        : "/settings",
  );

  let collapsedGroups = $state<Record<string, boolean>>({});
  let navigationViewport = $state<HTMLElement | null>(null);
  let navigationStart = $state<HTMLDivElement>();
  let navigationEnd = $state<HTMLDivElement>();
  let canScrollUp = $state(false);
  let canScrollDown = $state(false);

  $effect(() => {
    const start = navigationStart;
    const end = navigationEnd;
    if (!navigationViewport || !start || !end) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.target === start) {
            canScrollUp = entry.intersectionRatio < 1;
          } else {
            canScrollDown = entry.intersectionRatio < 1;
          }
        }
      },
      { root: navigationViewport, threshold: 1 },
    );
    observer.observe(start);
    observer.observe(end);

    return () => observer.disconnect();
  });

  const toggleGroup = (label: string) => {
    collapsedGroups = {
      ...collapsedGroups,
      [label]: !collapsedGroups[label],
    };
  };
</script>

<Sidebar.Root
  collapsible="offcanvas"
  class={cn(
    "border-e border-sidebar-border/80 bg-sidebar",
    trialBannerVisible && "md:top-10 md:h-[calc(100svh-2.5rem)]",
  )}
>
  <div class="relative flex h-full min-h-0 flex-1 flex-col">
    <div
      class={`absolute inset-0 flex min-h-0 flex-col transition-[opacity,transform] duration-150 motion-reduce:transition-none ${leftRail?.active ? "pointer-events-none -translate-x-1 opacity-0" : "translate-x-0 opacity-100"}`}
      inert={!!leftRail?.active}
      aria-hidden={!!leftRail?.active}
      data-testid="app-navigation"
    >
      <Sidebar.Header class="shrink-0 gap-0 px-1.5 py-0">
        <div class="flex h-14 items-center">
          <AppSidebarOrganizationSwitcher
            {organizations}
            {activeOrganizationId}
            redirectTo={footerOnly ? "/apps/new" : undefined}
          />
        </div>
        {#if !footerOnly && !sidebar.isMobile}
          <AppSidebarFind
            appId={currentAppId}
            {navigationGroups}
            dashboards={page.data.dashboards ?? []}
            available={sidebar.open && !leftRail?.active}
          />
        {/if}
      </Sidebar.Header>

      <Sidebar.Content
        bind:ref={navigationViewport}
        class="navigation-scroll gap-1"
        data-fade-top={!footerOnly && canScrollUp ? "" : undefined}
        data-fade-bottom={!footerOnly && canScrollDown ? "" : undefined}
      >
        {#if !footerOnly}
          <!-- The scroll markers double as vertical padding. -->
          <div
            bind:this={navigationStart}
            class="-mb-1 h-2 shrink-0"
            aria-hidden="true"
          ></div>
        {/if}
        {#each footerOnly ? [] : navigationGroups as group (group.label)}
          <Sidebar.Group class="py-0!">
            {#if group.label}
              <Sidebar.GroupLabel>
                {#snippet child({ props })}
                  <button
                    type="button"
                    {...props}
                    class={cn(
                      (props.class as string | undefined) ?? "",
                      "w-full justify-between pr-3",
                    )}
                    aria-expanded={!collapsedGroups[group.label]}
                    onclick={() => toggleGroup(group.label)}
                  >
                    <span>{group.label}</span>
                    <IconCaretRightFilled
                      class={cn(
                        "size-3.5! opacity-70 transition-transform",
                        collapsedGroups[group.label] ? "" : "rotate-90",
                      )}
                    />
                  </button>
                {/snippet}
              </Sidebar.GroupLabel>
            {/if}
            <Sidebar.GroupContent
              class={group.label && collapsedGroups[group.label]
                ? "hidden"
                : ""}
            >
              <Sidebar.Menu class="gap-0.5">
                {#each group.items as item (item.href)}
                  <Sidebar.MenuItem>
                    {@const Icon = item.icon}
                    {@const href = item.href}
                    {@const isActive =
                      item.label === "Dashboards"
                        ? page.url.pathname === href
                        : page.url.pathname.includes(href)}
                    <Sidebar.MenuButton
                      class="group/menu-btn relative gap-2.5 overflow-visible"
                      {isActive}
                      tooltipContent={item.label}
                    >
                      {#snippet child({ props })}
                        <!-- Navigation hrefs are app-relative paths built in app-sidebar-navigation-groups.ts. -->
                        <!-- eslint-disable svelte/no-navigation-without-resolve -->
                        <a
                          {href}
                          {...props}
                          onclick={() => {
                            if (sidebar.isMobile) sidebar.setOpenMobile(false);
                          }}
                        >
                          {#if isActive}
                            <span
                              class="absolute -left-2 h-4 w-1 rounded-r-md bg-primary/80"
                            >
                            </span>
                          {/if}
                          <Icon class="opacity-80" />
                          <span>{item.label}</span>
                        </a>
                        <!-- eslint-enable svelte/no-navigation-without-resolve -->
                      {/snippet}
                    </Sidebar.MenuButton>

                    {#if item.submenu && item.submenu.length > 0}
                      <Sidebar.MenuSub class="mr-0 ml-4 pr-0">
                        {#each item.submenu as subitem (subitem.href)}
                          {@const isSubitemActive =
                            page.url.pathname === subitem.href ||
                            page.url.pathname.startsWith(`${subitem.href}/`)}
                          <Sidebar.MenuSubItem>
                            {#if isSubitemActive}
                              <span
                                aria-hidden="true"
                                class="absolute top-1/2 -left-9 h-4 w-1 -translate-y-1/2 rounded-r-md bg-primary/80"
                              ></span>
                            {/if}
                            <Sidebar.MenuSubButton
                              class="h-8 w-full"
                              isActive={isSubitemActive}
                            >
                              {#snippet child({ props })}
                                <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
                                <a href={subitem.href} {...props}>
                                  <span class="truncate">{subitem.label}</span>
                                </a>
                              {/snippet}
                            </Sidebar.MenuSubButton>
                          </Sidebar.MenuSubItem>
                        {/each}
                      </Sidebar.MenuSub>
                    {/if}
                  </Sidebar.MenuItem>
                {/each}
              </Sidebar.Menu>
            </Sidebar.GroupContent>
          </Sidebar.Group>
        {/each}
        {#if !footerOnly}
          <div
            bind:this={navigationEnd}
            class="-mt-1 h-2 shrink-0"
            aria-hidden="true"
          ></div>
        {/if}
      </Sidebar.Content>

      <Sidebar.Footer class="shrink-0 gap-0 p-0">
        {#if !footerOnly}
          {#if billingSummary?.billingStatus === "trialing" && billingSummary.trialEnd}
            <AppSidebarTrialCard
              href={`${settingsHref}/billing`}
              trialStart={billingSummary.trialStart}
              trialEnd={billingSummary.trialEnd}
            />
          {/if}
          {#if page.data.capabilities.billing}
            <AppSidebarUsageCard
              includedBytes={billingSummary?.includedBytes ?? 0}
              logsIngestedBytes={billingSummary?.logsIngestedBytes ?? 0}
              tracesIngestedBytes={billingSummary?.tracesIngestedBytes ?? 0}
              metricsIngestedBytes={billingSummary?.metricsIngestedBytes ?? 0}
              chatCreditsUsed={billingSummary?.chatUsage?.usedCredits ?? 0}
              chatCreditsIncluded={billingSummary?.chatUsage?.includedCredits ??
                0}
            />{/if}
        {/if}
        <Sidebar.Group>
          <Sidebar.GroupContent>
            <Sidebar.Menu class="gap-0.5">
              {#if page.data.capabilities.feedback}
                <AppSidebarFeedback {user} />
              {:else}
                <Sidebar.MenuItem>
                  <Sidebar.MenuButton class="gap-2.5" tooltipContent="Feedback">
                    {#snippet child({ props })}
                      <a
                        href="https://github.com/orvo-sh/orvo/issues"
                        target="_blank"
                        rel="noreferrer"
                        {...props}
                      >
                        <IconMessageCircle class="opacity-75" />
                        <span>Feedback</span>
                      </a>
                    {/snippet}
                  </Sidebar.MenuButton>
                </Sidebar.MenuItem>
              {/if}
              <Sidebar.MenuItem>
                <Sidebar.MenuButton
                  class="gap-2.5"
                  isActive={!!settingsHref &&
                    page.url.pathname.startsWith(settingsHref)}
                  tooltipContent="Settings"
                >
                  disabled={!settingsHref}
                  {#snippet child({ props })}
                    {#if settingsHref}
                      <!-- eslint-disable svelte/no-navigation-without-resolve -->
                      <a
                        href={settingsHref}
                        {...props}
                        onclick={() => {
                          if (sidebar.isMobile) sidebar.setOpenMobile(false);
                        }}
                      >
                        {#if page.url.pathname.startsWith(settingsHref)}
                          <span
                            class="absolute -left-2 h-4 w-1 rounded-r-md bg-primary/80"
                          >
                          </span>
                        {/if}
                        <GearSixIcon class="opacity-75" />
                        <span>Settings</span>
                      </a>
                      <!-- eslint-enable svelte/no-navigation-without-resolve -->
                    {:else}
                      <button type="button" {...props} disabled>
                        <GearSixIcon class="opacity-75" />
                        <span>Settings</span>
                      </button>
                    {/if}
                  {/snippet}
                </Sidebar.MenuButton>
              </Sidebar.MenuItem>

              <Sidebar.MenuItem>
                <Sidebar.MenuButton
                  class="gap-2.5"
                  tooltipContent="Documentation"
                >
                  {#snippet child({ props })}
                    <a
                      href="https://orvo.sh/docs"
                      target="_blank"
                      rel="noreferrer"
                      {...props}
                    >
                      <BookOpenTextIcon class="opacity-75" />
                      <span>Documentation</span>
                    </a>
                  {/snippet}
                </Sidebar.MenuButton>
              </Sidebar.MenuItem>
              <AppSidebarUserNav {user} {settingsHref} />
            </Sidebar.Menu>
          </Sidebar.GroupContent>
        </Sidebar.Group>
      </Sidebar.Footer>
    </div>
    <LeftRail.Host />
  </div>
</Sidebar.Root>

<style>
  :global(.navigation-scroll[data-fade-top]),
  :global(.navigation-scroll[data-fade-bottom]) {
    mask-image: linear-gradient(
      to bottom,
      transparent,
      rgb(0 0 0 / 16%) calc(var(--fade-top, 0px) / 4),
      rgb(0 0 0 / 50%) calc(var(--fade-top, 0px) / 2),
      rgb(0 0 0 / 84%) calc(var(--fade-top, 0px) * 0.75),
      black var(--fade-top, 0px),
      black calc(100% - var(--fade-bottom, 0px)),
      rgb(0 0 0 / 84%) calc(100% - var(--fade-bottom, 0px) * 0.75),
      rgb(0 0 0 / 50%) calc(100% - var(--fade-bottom, 0px) / 2),
      rgb(0 0 0 / 16%) calc(100% - var(--fade-bottom, 0px) / 4),
      transparent
    );
  }

  :global(.navigation-scroll[data-fade-top]) {
    --fade-top: min(2.5rem, 50%);
  }

  :global(.navigation-scroll[data-fade-bottom]) {
    --fade-bottom: min(2.5rem, 50%);
  }
</style>
