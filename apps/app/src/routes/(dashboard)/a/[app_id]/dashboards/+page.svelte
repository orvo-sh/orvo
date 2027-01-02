<script lang="ts">
  import { settleCommand } from "$lib/utils/settle-command";
  import { resolve } from "$app/paths";
  import { goto, invalidateAll, replaceState } from "$app/navigation";
  import { page } from "$app/state";
  import {
    createDashboardCommand,
    deleteDashboardCommand,
    pinDashboardCommand,
  } from "$lib/api/dashboards.remote";
  import { Button, buttonVariants } from "@repo/components/ui/button";
  import * as ButtonGroup from "@repo/components/ui/button-group";
  import {
    dashboardTemplates,
    createDashboardFromTemplate,
  } from "$lib/dashboards/templates";
  import { dashboardLimit, dashboardPinLimit } from "$lib/dashboards/schema";
  import * as Card from "@repo/components/ui/card";
  import * as DropdownMenu from "@repo/components/ui/dropdown-menu";
  import * as Dialog from "@repo/components/ui/dialog";
  import { toast } from "@repo/components/ui/sonner";
  import {
    IconChevronDown,
    IconTemplate,
    IconSparkle,
    IconPlus,
    IconChevronRight,
    IconX,
    IconPinned,
    IconPinnedFilled,
    IconDots,
    IconCopy,
    IconTrash,
    IconArrowUpRight,
  } from "@tabler/icons-svelte";
  import PageContainer from "../_components/page-container/page-container.svelte";
  let { data } = $props();
  let templatesOpen = $state(false);
  let creating = $state<string | null>(null);
  const create = async (
    template?: (typeof dashboardTemplates)[number],
    withScout = false,
  ) => {
    if (creating) return;
    if (data.dashboards.length >= dashboardLimit) {
      toast.error(`You can create up to ${dashboardLimit} dashboards per app.`);
      return;
    }
    creating = withScout ? "scout" : (template?.id ?? "manual");
    try {
      const result = await createDashboardCommand({
        ...(template
          ? createDashboardFromTemplate(template)
          : {
              name: "Untitled dashboard",
              description: "",
              panels: [],
              timeRange: "last_hour",
            }),
        isDraft: true,
      });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      templatesOpen = false;
      await goto(
        resolve(`/a/${data.appId}/dashboards/${result.data.id}?edit=1`),
        {
          invalidateAll: true,
          state: {
            dashboardDraftOrigin: withScout
              ? "scout"
              : template
                ? "template"
                : "manual",
            ...(withScout ? { createWithScout: "dashboard" } : {}),
          },
        },
      );
    } catch {
      toast.error("Failed to create dashboard.");
    } finally {
      creating = null;
    }
  };
  let removing = $state<{ id: string; name: string } | null>(null);
  let busy = $state<string[]>([]);
  const dashboards = $derived(
    data.dashboards.toSorted(
      (a, b) =>
        Number(b.pinned) - Number(a.pinned) || a.name.localeCompare(b.name),
    ),
  );
  $effect(() => {
    if (page.url.searchParams.get("new") === "1") {
      void create();
      // Preserve SvelteKit's already-resolved URL while consuming the one-shot action.
      const next = new URL(page.url);
      next.searchParams.delete("new");
      // eslint-disable-next-line svelte/no-navigation-without-resolve
      replaceState(next, page.state);
    }
  });
  const action = async (id: string, run: () => Promise<void>) => {
    if (busy.includes(id)) return;
    busy = [...busy, id];
    try {
      await run();
    } catch {
      toast.error("Could not update dashboard.");
    } finally {
      busy = busy.filter((value) => value !== id);
    }
  };
  const pin = (id: string, pinned: boolean) =>
    action(id, async () => {
      const result = await pinDashboardCommand({ id, pinned });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      await invalidateAll();
      toast.success(pinned ? "Dashboard pinned." : "Dashboard unpinned.");
    });
  const duplicate = (id: string) =>
    action(id, async () => {
      // Get the complete saved definition through the detail load rather than copying list metadata.
      await goto(resolve(`/a/${data.appId}/dashboards/${id}?duplicate=1`));
    });
  const remove = async () => {
    if (!removing) return;
    await action(removing.id, async () => {
      const result = await settleCommand(
        deleteDashboardCommand({ id: removing!.id }),
      );
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      removing = null;
      await invalidateAll();
      toast.success("Dashboard deleted.");
    });
  };
  const formatUpdated = (value: string | Date) =>
    new Date(value).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
</script>

<PageContainer title="Dashboards" contentClass="min-h-0 p-0! overflow-hidden">
  {#snippet actions()}
    <ButtonGroup.Root aria-label="Create dashboard">
      <Button
        id="new-dashboard-button"
        loading={creating === "manual"}
        disabled={creating !== null || data.dashboards.length >= dashboardLimit}
        aria-label="New dashboard"
        onclick={() => create()}
      >
        <IconPlus data-slot="button-icon" />
        <span class="hidden sm:inline">New dashboard</span>
      </Button>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger>
          {#snippet child({ props })}
            <Button
              {...props}
              size="icon"
              disabled={creating !== null ||
                data.dashboards.length >= dashboardLimit}
              aria-label="More dashboard creation options"
              data-testid="dashboard-create-options"
            >
              <IconChevronDown data-slot="button-icon" />
            </Button>
          {/snippet}
        </DropdownMenu.Trigger>
        <DropdownMenu.Content align="end" class="w-max min-w-48">
          {#if page.data.capabilities.scout}<DropdownMenu.Item
              class="whitespace-nowrap"
              disabled={creating !== null}
              onSelect={() => void create(undefined, true)}
            >
              <IconSparkle /> Create with Scout
            </DropdownMenu.Item>{/if}
          <DropdownMenu.Item
            class="whitespace-nowrap"
            onSelect={() => queueMicrotask(() => (templatesOpen = true))}
          >
            <IconTemplate /> Create from template
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Root>
    </ButtonGroup.Root>
  {/snippet}

  {#if data.dashboards.length === 0}
    <div class="min-h-0 flex-1 p-3" data-testid="dashboards-empty">
      <div
        class="flex flex-col items-center pt-[5%] text-sm text-muted-foreground"
      >
        No dashboards yet.
      </div>
    </div>
  {:else}
    {@render dashboardList()}
  {/if}
</PageContainer>

{#snippet dashboardList()}
  <div class="min-h-0 flex-1 space-y-3 overflow-auto p-3">
    {#if data.dashboards.length >= dashboardLimit}
      <p class="text-sm text-muted-foreground" role="status">
        Limit of {dashboardLimit} dashboards reached.
      </p>
    {/if}
    <Card.Root
      class="max-h-full min-h-0 gap-0 divide-y overflow-y-auto rounded-xl p-0 shadow-xs"
      role="list"
      aria-label="Dashboards"
    >
      {#each dashboards as dashboard (dashboard.id)}
        <div
          role="listitem"
          class="flex items-center gap-2 px-2 py-2 transition-colors hover:bg-muted/50"
          data-testid="dashboard-row"
        >
          <a
            class="flex min-w-0 flex-1 flex-col gap-1 rounded-lg px-2 py-0.5 pt-0.75 focus-visible:outline-2 focus-visible:outline-ring"
            href={resolve(`/a/${data.appId}/dashboards/${dashboard.id}`)}
          >
            <p
              class="flex min-w-0 items-center gap-1 truncate text-sm font-medium"
            >
              <span class="truncate">{dashboard.name}</span>
              {#if dashboard.pinned}<IconPinnedFilled
                  class="size-3.5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />{/if}
            </p>
            <div
              class="flex flex-wrap items-center gap-x-1 text-[0.8rem] text-muted-foreground"
            >
              {#if dashboard.description}
                <span class="min-w-0 truncate">{dashboard.description}</span>
                <span aria-hidden="true">·</span>
              {/if}
              <span
                >Updated <time
                  datetime={new Date(dashboard.updatedAt).toISOString()}
                  >{formatUpdated(dashboard.updatedAt)}</time
                ></span
              >
            </div>
          </a>
          <div class="flex shrink-0 items-center gap-1">
            <DropdownMenu.Root>
              <DropdownMenu.Trigger
                class={buttonVariants({ variant: "ghost", size: "icon-sm" })}
                aria-label={`Actions for ${dashboard.name}`}
                ><IconDots /></DropdownMenu.Trigger
              >
              <DropdownMenu.Content
                align="end"
                class="w-max min-w-44 whitespace-nowrap"
              >
                <DropdownMenu.Item
                  onSelect={() =>
                    goto(
                      resolve(`/a/${data.appId}/dashboards/${dashboard.id}`),
                    )}
                >
                  <IconArrowUpRight /> Open dashboard
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  disabled={data.dashboards.length >= dashboardLimit}
                  onSelect={() => duplicate(dashboard.id)}
                >
                  <IconCopy /> Duplicate
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  disabled={busy.includes(dashboard.id) ||
                    (!dashboard.pinned &&
                      data.dashboards.filter((item) => item.pinned).length >=
                        dashboardPinLimit)}
                  onSelect={() => pin(dashboard.id, !dashboard.pinned)}
                >
                  {#if dashboard.pinned}<IconPinnedFilled />{:else}<IconPinned
                    />{/if}
                  {dashboard.pinned ? "Unpin dashboard" : "Pin dashboard"}
                </DropdownMenu.Item>
                <DropdownMenu.Separator />
                <DropdownMenu.Item
                  variant="destructive"
                  onSelect={() => {
                    removing = dashboard;
                  }}
                >
                  <IconTrash /> Delete
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Root>
          </div>
        </div>
      {/each}
    </Card.Root>
  </div>
{/snippet}

<Dialog.Root
  open={removing !== null}
  onOpenChange={(open) => {
    if (!open) removing = null;
  }}
  ><Dialog.Content class="sm:max-w-sm"
    ><Dialog.Header
      ><Dialog.Title>Delete dashboard?</Dialog.Title><Dialog.Description
        >“{removing?.name}” will be removed from dashboards and your sidebar.</Dialog.Description
      ></Dialog.Header
    ><Dialog.Footer
      ><Button variant="outline" onclick={() => (removing = null)}
        >Cancel</Button
      ><Button
        variant="destructive"
        loading={!!removing && busy.includes(removing.id)}
        onclick={remove}>Delete dashboard</Button
      ></Dialog.Footer
    ></Dialog.Content
  ></Dialog.Root
>

<Dialog.Root bind:open={templatesOpen}>
  <Dialog.Content
    class="max-h-[85dvh] grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden p-0 sm:max-w-lg"
    showCloseButton={false}
    data-testid="dashboard-template-dialog"
  >
    <Dialog.Header
      class="h-12 flex-row items-center justify-between gap-3 border-b bg-muted px-5"
    >
      <Dialog.Title class="text-sm leading-5">Dashboard templates</Dialog.Title>
      <Dialog.Close>
        {#snippet child({ props })}
          <Button
            {...props}
            variant="ghost"
            size="icon-sm"
            class="-mr-1.5 text-muted-foreground"
            aria-label="Close templates"
          >
            <IconX data-slot="button-icon" />
          </Button>
        {/snippet}
      </Dialog.Close>
    </Dialog.Header>
    <div class="min-h-0 space-y-1 overflow-y-auto p-2">
      {#each dashboardTemplates as template (template.id)}
        <Button
          variant="ghost"
          class="h-auto w-full justify-start gap-4 px-3 py-3 text-left whitespace-normal"
          loading={creating === template.id}
          loaderPosition="right"
          disabled={creating !== null ||
            data.dashboards.length >= dashboardLimit}
          onclick={() => create(template)}
          aria-label={`Use ${template.name} template`}
          data-testid={`dashboard-template-${template.id}`}
        >
          <span class="min-w-0 flex-1">
            <span class="block text-sm font-medium">{template.name}</span>
            <span class="mt-1 block text-sm font-normal text-muted-foreground"
              >{template.description}</span
            >
          </span>
          <IconChevronRight
            data-slot="button-icon"
            class="size-4 text-muted-foreground"
          />
        </Button>
      {/each}
    </div>
  </Dialog.Content>
</Dialog.Root>
