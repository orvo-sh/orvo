<script lang="ts">
  import { settleCommand } from "$lib/utils/settle-command";
  import { invalidateAll } from "$app/navigation";
  import { saveStatusPageComponentsCommand } from "$lib/api/status-pages.remote";
  import { Button } from "@repo/components/ui/button";
  import { Input } from "@repo/components/ui/input";
  import * as Select from "@repo/components/ui/select";
  import { toast } from "@repo/components/ui/sonner";
  import {
    IconArrowDown,
    IconArrowUp,
    IconPlus,
    IconTrash,
  } from "@tabler/icons-svelte";

  import { componentStatusLabels, type ManualStatus } from "./labels";

  type Row = {
    key: string;
    id?: string;
    displayName: string;
    description: string;
    groupName: string;
    monitorId: string | null;
    manualStatus: ManualStatus;
  };

  let {
    pageId,
    components,
    monitors,
  }: {
    pageId: string;
    components: {
      id: string;
      displayName: string;
      description: string | null;
      groupName: string | null;
      monitorId: string | null;
      manualStatus: ManualStatus;
    }[];
    monitors: {
      id: string;
      name: string;
      status: string;
      pausedAt: Date | null;
    }[];
  } = $props();

  const manualStatuses: ManualStatus[] = [
    "operational",
    "degraded",
    "partial_outage",
    "major_outage",
    "maintenance",
  ];

  const toRows = () =>
    components.map((component) => ({
      key: component.id,
      id: component.id,
      displayName: component.displayName,
      description: component.description ?? "",
      groupName: component.groupName ?? "",
      monitorId: component.monitorId,
      manualStatus: component.manualStatus,
    }));

  let rows = $state<Row[]>(toRows());
  let saving = $state(false);
  let dirty = $state(false);

  $effect(() => {
    // Take server data after a save or refresh, unless the user has unsaved edits.
    void components;
    if (!dirty) rows = toRows();
  });

  const change = (mutate: () => void) => {
    mutate();
    dirty = true;
  };

  const move = (index: number, by: -1 | 1) =>
    change(() => {
      const target = index + by;
      if (target < 0 || target >= rows.length) return;
      [rows[index], rows[target]] = [rows[target]!, rows[index]!];
    });

  const add = () =>
    change(() => {
      const monitor = monitors.find(
        (item) => !rows.some((row) => row.monitorId === item.id),
      );
      rows.push({
        key: crypto.randomUUID(),
        displayName: monitor?.name ?? "",
        description: "",
        groupName: "",
        monitorId: monitor?.id ?? null,
        manualStatus: "operational",
      });
    });

  const save = async () => {
    saving = true;
    const result = await settleCommand(
      saveStatusPageComponentsCommand({
        pageId,
        components: rows.map((row) => ({
          id: row.id,
          displayName: row.displayName,
          description: row.description,
          groupName: row.groupName,
          monitorId: row.monitorId,
          manualStatus: row.manualStatus,
        })),
      }),
    );
    saving = false;
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    dirty = false;
    await invalidateAll();
    toast.success("Components saved.");
  };
</script>

<div class="flex flex-col gap-4">
  <p class="text-sm text-muted-foreground">
    Each component is one line on the public page. Link it to an uptime monitor
    to set its status automatically, or set the status yourself. Monitor names
    and URLs are never shown publicly.
  </p>

  {#if rows.length === 0}
    <div
      class="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground"
    >
      No components yet.
    </div>
  {/if}

  <div class="flex flex-col gap-3">
    {#each rows as row, index (row.key)}
      <div
        class="grid gap-3 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
      >
        <label class="grid gap-1.5">
          <span class="text-xs font-medium text-muted-foreground"
            >Public name</span
          >
          <Input
            value={row.displayName}
            placeholder="API"
            oninput={(event) =>
              change(() => (row.displayName = event.currentTarget.value))}
          />
        </label>
        <label class="grid gap-1.5">
          <span class="text-xs font-medium text-muted-foreground"
            >Group (optional)</span
          >
          <Input
            value={row.groupName}
            placeholder="Core services"
            oninput={(event) =>
              change(() => (row.groupName = event.currentTarget.value))}
          />
        </label>
        <div class="flex items-end gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Move up"
            disabled={index === 0}
            onclick={() => move(index, -1)}
          >
            <IconArrowUp />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Move down"
            disabled={index === rows.length - 1}
            onclick={() => move(index, 1)}
          >
            <IconArrowDown />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Remove component"
            onclick={() => change(() => rows.splice(index, 1))}
          >
            <IconTrash />
          </Button>
        </div>
        <div class="grid gap-1.5">
          <span class="text-xs font-medium text-muted-foreground"
            >Status from</span
          >
          <Select.Root
            type="single"
            value={row.monitorId ?? "manual"}
            onValueChange={(value) =>
              change(() => (row.monitorId = value === "manual" ? null : value))}
          >
            <Select.Trigger class="w-full bg-background">
              {row.monitorId
                ? (monitors.find((monitor) => monitor.id === row.monitorId)
                    ?.name ?? "Monitor")
                : "Set manually"}
            </Select.Trigger>
            <Select.Content>
              <Select.Item value="manual" label="Set manually" />
              {#each monitors as monitor (monitor.id)}
                <Select.Item value={monitor.id} label={monitor.name} />
              {/each}
            </Select.Content>
          </Select.Root>
        </div>
        <div class="grid gap-1.5">
          <span class="text-xs font-medium text-muted-foreground">
            {row.monitorId ? "Status while the monitor is paused" : "Status"}
          </span>
          <Select.Root
            type="single"
            value={row.manualStatus}
            onValueChange={(value) =>
              change(() => (row.manualStatus = value as ManualStatus))}
          >
            <Select.Trigger class="w-full bg-background">
              {componentStatusLabels[row.manualStatus]}
            </Select.Trigger>
            <Select.Content>
              {#each manualStatuses as status (status)}
                <Select.Item
                  value={status}
                  label={componentStatusLabels[status]}
                />
              {/each}
            </Select.Content>
          </Select.Root>
        </div>
        <label class="grid gap-1.5 sm:col-span-3">
          <span class="text-xs font-medium text-muted-foreground"
            >Description (optional)</span
          >
          <Input
            value={row.description}
            placeholder="Shown on hover"
            oninput={(event) =>
              change(() => (row.description = event.currentTarget.value))}
          />
        </label>
      </div>
    {/each}
  </div>

  <div class="flex flex-wrap items-center justify-between gap-2">
    <Button variant="outline" onclick={add}><IconPlus /> Add component</Button>
    <Button loading={saving} disabled={!dirty} onclick={save}
      >Save components</Button
    >
  </div>
</div>
