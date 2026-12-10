<script lang="ts">
  import { appAnalytics } from "$lib/app-analytics";
  import { resolve } from "$app/paths";
  import {
    afterNavigate,
    beforeNavigate,
    onNavigate,
    goto,
    invalidateAll,
    replaceState,
  } from "$app/navigation";
  import { page } from "$app/state";
  import * as LeftRail from "$lib/left-rail";
  import * as Sidebar from "@repo/components/ui/sidebar";
  import * as Chat from "$lib/chat";
  import { createDashboardEditorController } from "$lib/dashboards/editor-controller";
  import { createDashboardPanel } from "$lib/dashboards/panels";
  import { onMount, tick, untrack } from "svelte";
  import {
    getDashboardPanelDataQuery,
    createDashboardCommand,
    updateDashboardCommand,
    pinDashboardCommand,
    deleteDashboardCommand,
    discardDashboardDraftCommand,
    touchDashboardDraftCommand,
  } from "$lib/api/dashboards.remote";
  import { getDeploymentMarkersQuery } from "$lib/api/deployments.remote";
  import type { DeploymentMarker } from "$lib/deployments/cluster-markers";
  import {
    dashboardDefinitionSchema,
    getDashboardDefinitionFingerprint,
    dashboardTimeRanges,
    dashboardPinLimit,
    type DashboardPanel,
  } from "$lib/dashboards/schema";
  import { nextPosition, placePanel } from "$lib/dashboards/grid";
  import { genId } from "@repo/utils";
  import { Button } from "@repo/components/ui/button";
  import { Input } from "@repo/components/ui/input";
  import { Label } from "@repo/components/ui/label";
  import { Textarea } from "@repo/components/ui/textarea";
  import * as Tabs from "@repo/components/ui/tabs";
  import * as Dialog from "@repo/components/ui/dialog";
  import * as DropdownMenu from "@repo/components/ui/dropdown-menu";
  import * as Select from "@repo/components/ui/select";
  import { toast } from "@repo/components/ui/sonner";
  import {
    IconPlus,
    IconPencil,
    IconDeviceFloppy,
    IconArrowBackUp,
    IconArrowForwardUp,
    IconDots,
    IconRefresh,
    IconPinned,
    IconTrash,
    IconPinnedFilled,
    IconChartLine,
    IconNumber123,
    IconTable,
    IconChartBar,
    IconChartDonut,
    IconGauge,
    IconTerminal2,
    IconTypography,
    IconRocket,
  } from "@tabler/icons-svelte";
  import PageContainer from "../../_components/page-container/page-container.svelte";
  import DashboardGrid from "../_components/dashboard-grid.svelte";
  import PanelSettings from "../_components/panel-settings.svelte";
  import DashboardRequirements from "../_components/dashboard-requirements.svelte";
  let { data } = $props();
  const chat = Chat.useChatState();
  const sidebar = Sidebar.useSidebar();
  let loadedId = $state("");
  let name = $state(untrack(() => data.dashboard.name));
  let description = $state(untrack(() => data.dashboard.description));
  let panels = $state<DashboardPanel[]>(
    untrack(() => structuredClone($state.snapshot(data.dashboard.panels))),
  );
  let timeRange = $state<(typeof dashboardTimeRanges)[number]>("last_hour");
  let editing = $state(
    untrack(
      () => data.dashboard.isDraft || page.url.searchParams.get("edit") === "1",
    ),
  );
  let saving = $state(false);
  let showErrors = $state(false);
  let deleting = $state(false);
  let deleteOpen = $state(false);
  let leaveDelta = $state<number | undefined>();
  let gridWidth = $state(0);
  let pinning = $state(false);
  let selectedId = $state<string | null>(null);
  let addPanelOpen = $state(false);
  let editorTab = $state("details");
  let refresh = $state(0);
  let deploymentMarkers = $state<DeploymentMarker[]>([]);
  let showDeploys = $state(true);

  $effect(() => {
    const preset = timeRange;
    void refresh;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      void getDeploymentMarkersQuery({
        time: { kind: "preset", preset },
      })
        .run()
        .then((res) => {
          if (active && res.success) {
            deploymentMarkers = res.data.markers;
          }
        })
        .catch(() => {});
    });
    return () => {
      active = false;
    };
  });
  let history = $state<DashboardPanel[][]>([]);
  let future = $state<DashboardPanel[][]>([]);
  let savedDefinition = $state("");
  let leaveHref = $state<string | null>(null);
  let leaveOpen = $state(false);
  let allowLeave = false;
  let returnHref = $state<string>(
    untrack(() => resolve(`/a/${data.appId}/dashboards/${data.dashboard.id}`)),
  );
  afterNavigate(({ from, to }) => {
    if (to?.url.searchParams.get("edit") !== "1") return;
    if (
      from?.url.pathname.startsWith(`/a/${data.appId}/`) &&
      from.url.pathname !== to.url.pathname
    )
      returnHref = `${from.url.pathname}${from.url.search}`;
    else
      returnHref = resolve(`/a/${data.appId}/dashboards/${data.dashboard.id}`);
  });
  let duplicateId = $state("");
  const definition = $derived({ name, description, timeRange, panels });
  const dirty = $derived(
    getDashboardDefinitionFingerprint(definition) !== savedDefinition,
  );
  const selected = $derived(panels.find((panel) => panel.id === selectedId));
  const pinned = $derived(
    data.dashboards.some(
      (dashboard) => dashboard.id === data.dashboard.id && dashboard.pinned,
    ),
  );
  const reset = () => {
    name = data.dashboard.name;
    description = data.dashboard.description;
    panels = structuredClone($state.snapshot(data.dashboard.panels));
    timeRange = data.dashboard.timeRange;
    savedDefinition = getDashboardDefinitionFingerprint({
      name,
      description,
      timeRange,
      panels,
    });
    history = [];
    future = [];
    selectedId = null;

    addPanelOpen = false;
  };
  $effect(() => {
    const id = data.dashboard.id;
    if (loadedId !== id)
      untrack(() => {
        reset();
        loadedId = id;
        editing =
          data.dashboard.isDraft || page.url.searchParams.get("edit") === "1";
        if (editing) {
          editorTab = "details";
        }
      });
  });
  $effect(() => {
    const isEditing = editing;
    untrack(() => {
      if (loadedId !== data.dashboard.id) return;
      const next = new URL(page.url);
      if ((next.searchParams.get("edit") === "1") === isEditing) return;
      if (isEditing) next.searchParams.set("edit", "1");
      else next.searchParams.delete("edit");
      // Preserve the current resolved URL and unrelated query parameters.
      // eslint-disable-next-line svelte/no-navigation-without-resolve
      replaceState(next, page.state);
    });
  });
  $effect(() => {
    if (
      page.url.searchParams.get("duplicate") === "1" &&
      duplicateId !== data.dashboard.id
    ) {
      duplicateId = data.dashboard.id;
      untrack(async () => {
        try {
          const result = await createDashboardCommand({
            name: `${data.dashboard.name.slice(0, 113)} (copy)`,
            description: data.dashboard.description,
            timeRange: data.dashboard.timeRange,
            panels: data.dashboard.panels,
            isDraft: true,
          });
          if (!result.success) {
            toast.error(result.error);
            return;
          }
          allowLeave = true;
          await goto(
            resolve(`/a/${data.appId}/dashboards/${result.data.id}?edit=1`),
            {
              replaceState: true,
              state: { dashboardDraftOrigin: "duplicate" },
            },
          );
          await invalidateAll();
          allowLeave = false;
        } catch {
          toast.error("Failed to duplicate dashboard.");
        }
      });
    }
  });
  beforeNavigate((navigation) => {
    if (allowLeave) return;
    if (
      !navigation.willUnload &&
      navigation.to?.url.pathname === navigation.from?.url.pathname
    )
      return;
    if (saving || deleting) {
      navigation.cancel();
      if (!navigation.willUnload)
        toast.info("Wait for the dashboard action to finish.");
      return;
    }
    if (!editing || !dirty) return;
    navigation.cancel();
    if (navigation.willUnload) return;
    leaveHref = navigation.to?.url.href ?? null;
    leaveDelta = navigation.type === "popstate" ? navigation.delta : undefined;
    leaveOpen = true;
  });
  let scoutDraftId = $state("");
  onNavigate(async (navigation) => {
    if (
      !data.dashboard.isDraft ||
      (!allowLeave && dirty) ||
      navigation.to?.url.pathname === navigation.from?.url.pathname
    )
      return;
    if (
      scoutDraftId === data.dashboard.id &&
      !dirty &&
      chat.context?.kind === "dashboard" &&
      chat.context.resourceId === data.dashboard.id &&
      !chat.activeChatId &&
      !chat.composerAttachmentCount &&
      (!chat.composerDraft ||
        chat.composerDraft === "Help me create a dashboard for ")
    ) {
      chat.closeRail();
      chat.composerPrefill = null;
      chat.composerDraft = "";
      chat.newChat();
    }
    try {
      await discardDashboardDraftCommand({ id: data.dashboard.id });
    } catch {
      // Daily cleanup removes abandoned drafts if this request cannot finish.
    }
  });
  onMount(() => {
    const touchDraft = () => {
      if (data.dashboard.isDraft && document.visibilityState === "visible") {
        void touchDashboardDraftCommand({ id: data.dashboard.id }).catch(
          () => {},
        );
      }
    };
    touchDraft();
    const timer = setInterval(touchDraft, 5 * 60 * 1000);
    document.addEventListener("visibilitychange", touchDraft);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", touchDraft);
    };
  });
  const cancelEdit = async () => {
    leaveDelta = undefined;
    leaveHref = data.dashboard.isDraft
      ? resolve(`/a/${data.appId}/dashboards`)
      : null;
    if (dirty) {
      leaveOpen = true;
    } else if (leaveHref) {
      // This destination was resolved above.
      // eslint-disable-next-line svelte/no-navigation-without-resolve
      await goto(leaveHref, { invalidateAll: true });
    } else {
      reset();
      editing = false;
    }
  };
  const discardAndLeave = async () => {
    allowLeave = true;
    leaveOpen = false;
    try {
      if (leaveDelta) window.history.go(leaveDelta);
      else if (leaveHref) {
        // SvelteKit supplied or resolved this destination.
        // eslint-disable-next-line svelte/no-navigation-without-resolve
        await goto(leaveHref, { invalidateAll: true });
        allowLeave = false;
      } else {
        reset();
        editing = false;
        allowLeave = false;
      }
    } catch {
      allowLeave = false;
      toast.error("Could not leave the dashboard. Try again.");
    }
  };
  const deleteDashboard = async () => {
    if (saving || deleting) return;
    deleting = true;
    try {
      const result = await deleteDashboardCommand({ id: data.dashboard.id });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      allowLeave = true;
      deleteOpen = false;
      await goto(resolve(`/a/${data.appId}/dashboards`), {
        invalidateAll: true,
      });
      toast.success("Dashboard deleted.");
    } catch {
      allowLeave = false;
      toast.error("Failed to delete dashboard.");
    } finally {
      deleting = false;
    }
  };

  const changePanels = (next: DashboardPanel[]) => {
    history = [...history.slice(-49), structuredClone($state.snapshot(panels))];
    future = [];
    panels = next;
  };
  const select = (id: string) => {
    selectedId = id;
    addPanelOpen = false;
    editorTab = "details";
    if (sidebar.isMobile) sidebar.setOpenMobile(true);
  };
  const addPanel = (visualization: DashboardPanel["visualization"]) => {
    const panel = createDashboardPanel(panels, visualization);
    changePanels([...panels, panel]);
    select(panel.id);
  };
  const updatePanel = (patch: Partial<DashboardPanel>) => {
    if (!selected) return;
    const next = panels.map((panel) =>
      panel.id === selectedId ? { ...panel, ...patch } : panel,
    );
    changePanels(
      patch.w !== undefined || patch.h !== undefined
        ? placePanel(next, selected.id, {
            x: selected.x,
            y: selected.y,
            w: Math.min(24 - selected.x, patch.w ?? selected.w),
            h: patch.h ?? selected.h,
          })
        : next,
    );
  };
  const duplicatePanel = (id: string) => {
    const panel = panels.find((p) => p.id === id)!;
    const copy = {
      ...panel,
      id: genId("panel"),
      title: `${panel.title.slice(0, 113)} (copy)`,
      ...nextPosition(panels, panel.w, panel.h),
    };
    changePanels([...panels, copy]);
    select(copy.id);
  };
  const removePanel = (id: string) => {
    changePanels(panels.filter((panel) => panel.id !== id));
    if (selectedId === id) {
      selectedId = null;
      addPanelOpen = false;
    }
  };
  const save = async (candidate = $state.snapshot(definition)) => {
    if (saving || deleting)
      return {
        success: false,
        error: "A dashboard save is already in progress.",
      };
    const validated = dashboardDefinitionSchema.safeParse(candidate);
    if (!validated.success) {
      showErrors = true;
      const panelIssue = validated.error.issues.find(
        (issue) =>
          issue.path[0] === "panels" && typeof issue.path[1] === "number",
      );
      if (panelIssue) {
        selectedId = candidate.panels[Number(panelIssue.path[1])]?.id ?? null;
        editorTab = "details";
      }
      toast.error(
        validated.error.issues[0]?.message ?? "Check dashboard settings.",
      );
      return {
        success: false,
        error: validated.error.issues[0]?.message ?? "Invalid dashboard.",
      };
    }
    if (
      !data.dashboard.isDraft &&
      getDashboardDefinitionFingerprint(validated.data) === savedDefinition
    )
      return { success: true };
    saving = true;
    const publishing = data.dashboard.isDraft;
    const origin = page.state.dashboardDraftOrigin ?? "unknown";
    try {
      const result = await updateDashboardCommand({
        ...validated.data,
        id: data.dashboard.id,
        revision: data.dashboard.revision,
      });
      if (!result.success) {
        toast.error(result.error);
        return { success: false, error: result.error };
      }
      if (publishing) appAnalytics.dashboardSaved(origin);
      savedDefinition = getDashboardDefinitionFingerprint(validated.data);
      editing =
        getDashboardDefinitionFingerprint($state.snapshot(definition)) !==
        savedDefinition;

      addPanelOpen = false;

      await invalidateAll();
      if (!editing) {
        allowLeave = true;
        // Destination comes from SvelteKit navigation or resolve above.
        // eslint-disable-next-line svelte/no-navigation-without-resolve
        await goto(returnHref, {
          replaceState: true,
          noScroll: true,
          keepFocus: true,
        });
        allowLeave = false;
      }
      toast.success("Dashboard saved.");
      return { success: true };
    } catch {
      allowLeave = false;
      toast.error("Failed to save dashboard.");
      return { success: false, error: "Failed to save dashboard." };
    } finally {
      saving = false;
    }
  };
  const togglePin = async () => {
    pinning = true;
    try {
      const result = await pinDashboardCommand({
        id: data.dashboard.id,
        pinned: !pinned,
      });
      if (!result.success) toast.error(result.error);
      else await invalidateAll();
    } catch {
      toast.error("Failed to update pin.");
    } finally {
      pinning = false;
    }
  };

  const dashboardChatContext = $derived<Chat.ChatContextDescriptor>({
    kind: "dashboard",
    resourceId: data.dashboard.id,
    label: name || "Dashboard",
    metadata: { panelCount: panels.length, timeRange, editing },
  });
  $effect(() => {
    const id = data.dashboard.id;
    let active = true;
    const controller = untrack(() =>
      createDashboardEditorController({
        editorId: genId("editor"),
        dashboardId: id,
        isActive: () => active && data.dashboard.id === id,
        getForm: () => $state.snapshot(definition),
        getGridWidth: () => gridWidth,
        setForm: (next) => {
          editing = true;
          name = next.name;
          description = next.description;
          timeRange = next.timeRange;
          changePanels(next.panels);
        },
        reveal: async (panelId) => {
          if (panelId) select(panelId);
          await tick();
        },
        preview: (panel, timeRange) =>
          getDashboardPanelDataQuery({ panel, timeRange }).run(),
        save,
      }),
    );
    chat.dashboardEditor = controller;
    chat.dashboardEditorPrompts = [
      {
        label: "Track Scout token usage",
        prompt:
          "Create and save a dashboard for Scout token usage. Include input tokens, output tokens, token usage over time, and usage by model. Check real panel data and tell me if telemetry is not available yet.",
      },
      {
        label: "Add a latency chart",
        prompt:
          "Add a p95 latency chart grouped by service to this dashboard and save it. Preserve the existing panels.",
      },
      {
        label: "Explain this dashboard",
        prompt:
          "Explain what this dashboard measures and what its current data shows. Do not modify it.",
      },
    ];
    return () => {
      active = false;
      if (chat.dashboardEditor === controller) {
        chat.dashboardEditor = null;
        chat.dashboardEditorPrompts = [];
      }
    };
  });
  $effect(() => {
    const open = chat.railOpen;
    const context = $state.snapshot(dashboardChatContext);
    untrack(() => {
      if (open && chat.context?.kind === "dashboard") chat.context = context;
    });
  });
  $effect(() => {
    if (page.state.createWithScout !== "dashboard") return;
    untrack(() => {
      const state = { ...page.state };
      delete state.createWithScout;
      // Consume the navigation-only request before opening the composer.
      // eslint-disable-next-line svelte/no-navigation-without-resolve
      replaceState(page.url, state);
      scoutDraftId = data.dashboard.id;
      void chat.openContext($state.snapshot(dashboardChatContext), {
        prefill: "Help me create a dashboard for ",
      });
    });
  });

  const timeOptions = [
    { value: "last_30_minutes", label: "30m" },
    { value: "last_hour", label: "1h" },
    { value: "last_4_hours", label: "4h" },
    { value: "last_24_hours", label: "24h" },
    { value: "last_7_days", label: "7d" },
  ];
</script>

<svelte:head><title>{name} · Dashboards · Orvo</title></svelte:head>

<PageContainer
  title={name || "Dashboard"}
  scout={dashboardChatContext}
  back={{ href: `/a/${data.appId}/dashboards`, title: "Dashboards" }}
  contentClass="overflow-hidden"
>
  {#snippet actions()}
    {#if deploymentMarkers.length > 0}
      <Button
        variant={showDeploys ? "secondary" : "outline"}
        size="sm"
        class="h-8 rounded-lg"
        aria-pressed={showDeploys}
        onclick={() => {
          showDeploys = !showDeploys;
        }}
      >
        <IconRocket data-slot="button-icon" />
        Deploys ({deploymentMarkers.length})
      </Button>
    {/if}
    {#if editing}
      <span
        class="hidden text-xs text-muted-foreground @min-[56rem]/page-header:inline"
        role="status"
        >{dirty || data.dashboard.isDraft ? "Unsaved changes" : "Saved"}</span
      >
    {/if}
    <Select.Root
      type="single"
      value={timeRange}
      onValueChange={(value) => {
        if (value) timeRange = value as typeof timeRange;
      }}
    >
      <Select.Trigger
        aria-label="Time range"
        class="w-auto min-w-18 bg-background @min-[56rem]/page-header:hidden"
      >
        Last {timeOptions.find((option) => option.value === timeRange)?.label}
      </Select.Trigger>
      <Select.Content>
        {#each timeOptions as option (option.value)}<Select.Item
            value={option.value}>Last {option.label}</Select.Item
          >{/each}
      </Select.Content>
    </Select.Root>
    <div
      class="hidden gap-1 rounded-lg border bg-secondary p-0.75 @min-[56rem]/page-header:flex"
      role="group"
      aria-label="Time range"
    >
      {#each timeOptions as option (option.value)}
        <Button
          class="h-6"
          variant={timeRange === option.value ? "default" : "ghost"}
          size="sm"
          aria-pressed={timeRange === option.value}
          onclick={() => (timeRange = option.value as typeof timeRange)}
          >{option.label}</Button
        >
      {/each}
    </div>
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        {#snippet child({ props })}
          <Button
            {...props}
            variant="ghost"
            size="icon"
            aria-label="More dashboard actions"
            disabled={saving || deleting}
            data-testid="dashboard-more-actions"
            ><IconDots data-slot="button-icon" /></Button
          >
        {/snippet}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content
        align="end"
        class="w-max min-w-48 whitespace-nowrap"
      >
        {#if !editing}
          <DropdownMenu.Item
            id="edit-dashboard-button"
            onSelect={() => {
              returnHref = resolve(
                `/a/${data.appId}/dashboards/${data.dashboard.id}`,
              );
              editing = true;
              editorTab = "details";
            }}><IconPencil />Edit dashboard</DropdownMenu.Item
          >
        {/if}
        <DropdownMenu.Item
          disabled={data.dashboard.isDraft ||
            pinning ||
            (!pinned &&
              data.dashboards.filter((item) => item.pinned).length >=
                dashboardPinLimit)}
          onSelect={() => void togglePin()}
        >
          {#if pinned}<IconPinnedFilled />{:else}<IconPinned />{/if}
          {pinned ? "Unpin dashboard" : "Pin dashboard"}
        </DropdownMenu.Item>
        <DropdownMenu.Item onSelect={() => refresh++}
          ><IconRefresh /> Refresh data</DropdownMenu.Item
        >
        {#if editing}
          <DropdownMenu.Item
            class="sm:hidden"
            disabled={saving || deleting}
            onSelect={() => void cancelEdit()}>Cancel editing</DropdownMenu.Item
          >
        {/if}
        <DropdownMenu.Separator />
        <DropdownMenu.Item
          variant="destructive"
          disabled={saving || deleting}
          onSelect={() => queueMicrotask(() => (deleteOpen = true))}
          ><IconTrash /> Delete dashboard</DropdownMenu.Item
        >
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  {/snippet}

  {#if !editing && !panels.length}<div
      class="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center"
    >
      <IconChartLine class="size-6 text-muted-foreground" />
      <p class="text-sm font-medium">Your dashboard is ready for panels</p>
      <Button
        variant="outline"
        onclick={() => {
          editing = true;

          addPanelOpen = true;
        }}><IconPlus data-slot="button-icon" />Add your first panel</Button
      >
    </div>
  {:else}<DashboardGrid
      bind:width={gridWidth}
      {panels}
      {editing}
      {timeRange}
      {refresh}
      deploymentMarkers={showDeploys ? deploymentMarkers : []}
      appId={data.appId}
      {selectedId}
      onselect={select}
      onclear={() => {
        selectedId = null;
        editorTab = "details";
      }}
      onchange={changePanels}
      onduplicate={duplicatePanel}
      ondelete={removePanel}
    />{/if}
</PageContainer>
<LeftRail.Panel
  active={editing}
  openOnMobile={page.state.createWithScout !== "dashboard" &&
    (!data.dashboard.isDraft || scoutDraftId !== data.dashboard.id)}
  title="Dashboard editor"
  onclose={() => void cancelEdit()}
>
  {#snippet actions()}
    <Button
      id="save-dashboard-button"
      data-testid="dashboard-save"
      variant="ghost"
      size="icon-sm"
      aria-label="Save dashboard"
      title="Save dashboard"
      loading={saving}
      disabled={(!dirty && !data.dashboard.isDraft) || saving || deleting}
      onclick={() => void save()}
      ><IconDeviceFloppy data-slot="button-icon" /></Button
    >
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Add panel"
      title="Add panel"
      data-testid="dashboard-add-panel"
      onclick={() => (addPanelOpen = true)}
    >
      <IconPlus data-slot="button-icon" />
    </Button>
  {/snippet}
  {@render editorRail()}
</LeftRail.Panel>
{#snippet editorRail()}
  <Tabs.Root bind:value={editorTab} class="flex min-h-0 flex-1 flex-col gap-0">
    <div class="relative shrink-0 bg-sidebar">
      <Tabs.List
        variant="line"
        class="flex h-10! min-h-10 w-full justify-start border-b bg-sidebar pr-20 pl-2"
      >
        <Tabs.Trigger
          value="details"
          class="px-2 after:bg-foreground data-active:text-foreground dark:data-active:text-foreground"
          >Details</Tabs.Trigger
        >
        <Tabs.Trigger
          value="requirements"
          class="px-2 after:bg-foreground data-active:text-foreground dark:data-active:text-foreground"
          >Requirements</Tabs.Trigger
        >
      </Tabs.List>
      <div class="absolute top-1/2 right-2 flex -translate-y-1/2 gap-1">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Undo panel change"
          disabled={!history.length}
          onclick={() => {
            future = [structuredClone($state.snapshot(panels)), ...future];
            panels = history.at(-1)!;
            history = history.slice(0, -1);
          }}><IconArrowBackUp data-slot="button-icon" /></Button
        >
        <Button
          variant="ghost"
          size="icon"
          aria-label="Redo panel change"
          disabled={!future.length}
          onclick={() => {
            history = [...history, structuredClone($state.snapshot(panels))];
            panels = future[0];
            future = future.slice(1);
          }}><IconArrowForwardUp data-slot="button-icon" /></Button
        >
      </div>
    </div>
    <Tabs.Content value="details" class="min-h-0 flex-1 overflow-y-auto">
      {#if selected}
        <PanelSettings panel={selected} {showErrors} onchange={updatePanel} />
      {:else}
        <div class="grid grid-cols-1 content-start gap-4 p-4">
          <div class="max-w-xl space-y-2">
            <Label for="edit-dashboard-name">Name</Label>
            <Input
              id="edit-dashboard-name"
              bind:value={name}
              maxlength={120}
              required
              placeholder="Untitled dashboard"
            />
          </div>
          <div class="max-w-xl space-y-2">
            <Label for="edit-dashboard-description"
              >Description <span class="font-normal text-muted-foreground"
                >(optional)</span
              ></Label
            >
            <Textarea
              id="edit-dashboard-description"
              bind:value={description}
              maxlength={500}
              rows={2}
              class="min-h-16"
              placeholder="What does this dashboard help you monitor?"
            />
          </div>
        </div>
      {/if}
    </Tabs.Content>
    <Tabs.Content
      value="requirements"
      class="flex min-h-0 flex-1 overflow-hidden"
    >
      <DashboardRequirements
        appId={data.appId}
        name={selected ? `${name} · ${selected.title}` : name}
        panels={selected ? [selected] : panels}
      />
    </Tabs.Content>
  </Tabs.Root>
{/snippet}
<Dialog.Root bind:open={addPanelOpen}>
  <Dialog.Content
    class="flex max-h-[85dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl"
    data-testid="dashboard-panel-dialog"
  >
    <Dialog.Header class="border-b p-4">
      <Dialog.Title>Add panel</Dialog.Title>
    </Dialog.Header>
    <div class="min-h-0 flex-1 overflow-y-auto">
      <div class="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4">
        {#each [{ value: "time_series", label: "Time series", icon: IconChartLine }, { value: "stat", label: "Stat", icon: IconNumber123 }, { value: "table", label: "Table", icon: IconTable }, { value: "bar", label: "Bar chart", icon: IconChartBar }, { value: "donut", label: "Donut chart", icon: IconChartDonut }, { value: "gauge", label: "Gauge", icon: IconGauge }, { value: "logs", label: "Logs", icon: IconTerminal2 }, { value: "text", label: "Text", icon: IconTypography }] as item (item.value)}<Button
            variant="outline"
            class="h-24 flex-col gap-3"
            onclick={() =>
              addPanel(item.value as DashboardPanel["visualization"])}
            ><item.icon
              data-slot="button-icon"
              class="size-6 text-primary"
            />{item.label}</Button
          >{/each}
      </div>
    </div>
    <Dialog.Footer class="border-t p-4">
      <Button onclick={() => (addPanelOpen = false)}>Done</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
<Dialog.Root bind:open={leaveOpen}
  ><Dialog.Content class="sm:max-w-sm"
    ><Dialog.Header
      ><Dialog.Title>Discard unsaved changes?</Dialog.Title><Dialog.Description
        >{data.dashboard.isDraft
          ? "This dashboard has not been saved. Leaving will discard the draft and your changes."
          : "Your saved dashboard will stay as it was."}</Dialog.Description
      ></Dialog.Header
    ><Dialog.Footer
      ><Button variant="outline" onclick={() => (leaveOpen = false)}
        >Keep editing</Button
      ><Button variant="destructive" onclick={discardAndLeave}
        >Discard changes</Button
      ></Dialog.Footer
    ></Dialog.Content
  ></Dialog.Root
>

<Dialog.Root bind:open={deleteOpen}>
  <Dialog.Content class="sm:max-w-sm">
    <Dialog.Header>
      <Dialog.Title>Delete dashboard?</Dialog.Title>
      <Dialog.Description
        >“{data.dashboard.name}” will be removed from dashboards and your
        sidebar.</Dialog.Description
      >
    </Dialog.Header>
    <Dialog.Footer>
      <Button
        variant="outline"
        disabled={deleting}
        onclick={() => (deleteOpen = false)}>Cancel</Button
      >
      <Button variant="destructive" loading={deleting} onclick={deleteDashboard}
        >Delete dashboard</Button
      >
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
