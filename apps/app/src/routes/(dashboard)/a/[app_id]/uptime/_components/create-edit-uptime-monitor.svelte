<script lang="ts">
  import { settleCommand } from "$lib/utils/settle-command";
  import { track } from "@repo/analytics";
  import { goto, invalidateAll } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import {
    createUptimeMonitorCommand,
    updateUptimeMonitorCommand,
  } from "$lib/api/uptime.remote";
  import { Badge } from "@repo/components/ui/badge";
  import { Button } from "@repo/components/ui/button";
  import * as Collapsible from "@repo/components/ui/collapsible";
  import * as Dialog from "@repo/components/ui/dialog";
  import { Input } from "@repo/components/ui/input";
  import * as Select from "@repo/components/ui/select";
  import { toast } from "@repo/components/ui/sonner";
  import { Switch } from "@repo/components/ui/switch";
  import { IconChevronDown } from "@tabler/icons-svelte";
  import type { Snippet } from "svelte";

  type Method = "GET" | "HEAD" | "POST";
  type KeywordMode = "contains" | "absent";

  export type EditableUptimeMonitor = {
    id: string;
    name: string;
    url: string;
    method: Method;
    followRedirects: boolean;
    expectedStatus: string[];
    keyword: string | null;
    keywordMode: KeywordMode;
    intervalSeconds: number;
    timeoutMs: number;
    degradedAfterMs: number | null;
    failuresToDown: number;
    successesToUp: number;
    destinationIds: string[];
  };

  const intervals = [
    { value: "30", label: "30 seconds" },
    { value: "60", label: "1 minute" },
    { value: "300", label: "5 minutes" },
    { value: "600", label: "10 minutes" },
    { value: "1800", label: "30 minutes" },
    { value: "3600", label: "1 hour" },
  ];
  const methods: Method[] = ["GET", "HEAD", "POST"];

  let {
    uptimeMonitor = null,
    destinations,
    onSuccess,
    child,
    children,
    class: className,
    open = $bindable(false),
  }: {
    uptimeMonitor?: EditableUptimeMonitor | null;
    destinations: {
      id: string;
      name: string;
      kind: "webhook" | "email" | "slack";
    }[];
    onSuccess?: () => void | Promise<void>;
    child?: Snippet<[{ props: Record<string, unknown> }]>;
    children?: Snippet;
    class?: string;
    open?: boolean;
  } = $props();

  let name = $state("");
  let url = $state("");
  let method = $state<Method>("GET");
  let interval = $state("60");
  let followRedirects = $state(true);
  let expectedStatus = $state("200-299");
  let keyword = $state("");
  let keywordMode = $state<KeywordMode>("contains");
  let timeoutSeconds = $state(10);
  let degradedAfterMs = $state<number | null>(null);
  let failuresToDown = $state(2);
  let successesToUp = $state(2);
  let selectedDestinationIds = $state<string[]>([]);
  let advancedOpen = $state(false);
  let submitting = $state(false);

  $effect(() => {
    if (!open) return;
    const source = uptimeMonitor;
    name = source?.name ?? "";
    url = source?.url ?? "https://";
    method = source?.method ?? "GET";
    interval = String(source?.intervalSeconds ?? 60);
    followRedirects = source?.followRedirects ?? true;
    expectedStatus = (source?.expectedStatus ?? ["200-299"]).join(", ");
    keyword = source?.keyword ?? "";
    keywordMode = source?.keywordMode ?? "contains";
    timeoutSeconds = Math.round((source?.timeoutMs ?? 10_000) / 1000);
    degradedAfterMs = source?.degradedAfterMs ?? null;
    failuresToDown = source?.failuresToDown ?? 2;
    successesToUp = source?.successesToUp ?? 2;
    selectedDestinationIds = [...(source?.destinationIds ?? [])];
    advancedOpen = false;
  });

  const submit = async () => {
    submitting = true;
    const payload = {
      name,
      url: url.trim(),
      method,
      followRedirects,
      expectedStatus: expectedStatus
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean),
      keyword: keyword.trim() === "" ? null : keyword.trim(),
      keywordMode,
      intervalSeconds: Number(interval),
      timeoutMs: Math.round(Number(timeoutSeconds) * 1000),
      degradedAfterMs:
        degradedAfterMs === null || String(degradedAfterMs) === ""
          ? null
          : Number(degradedAfterMs),
      failuresToDown: Number(failuresToDown),
      successesToUp: Number(successesToUp),
      destinationIds: selectedDestinationIds,
    };
    const result = uptimeMonitor
      ? await settleCommand(
          updateUptimeMonitorCommand({ id: uptimeMonitor.id, ...payload }),
        )
      : await settleCommand(createUptimeMonitorCommand(payload));
    submitting = false;

    if (!result.success) {
      toast.error(result.error);
      return;
    }

    open = false;
    if (!uptimeMonitor && result.data) {
      track("uptime_monitor_created");
      await goto(
        resolve("/(dashboard)/a/[app_id]/uptime/[uptime_monitor_id]", {
          app_id: page.params.app_id!,
          uptime_monitor_id: result.data.id,
        }),
        { invalidateAll: true },
      );
    } else {
      await invalidateAll();
    }
    await onSuccess?.();
    toast.success(
      uptimeMonitor ? "Uptime monitor updated." : "Uptime monitor created.",
    );
  };
</script>

<Dialog.Root bind:open>
  {#if child || children}
    <Dialog.Trigger class={className} {child}>
      {@render children?.()}
    </Dialog.Trigger>
  {/if}
  <Dialog.Content class="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
    <Dialog.Header>
      <Dialog.Title>
        {uptimeMonitor ? "Edit uptime monitor" : "Create uptime monitor"}
      </Dialog.Title>
      <Dialog.Description>
        We request this URL from three regions and open an incident when most of
        them see it fail.
      </Dialog.Description>
    </Dialog.Header>

    <div class="grid gap-4 py-2">
      <label class="grid gap-2">
        <span class="text-sm font-medium">Name</span>
        <Input bind:value={name} placeholder="Marketing site" />
      </label>

      <div class="grid gap-2">
        <span class="text-sm font-medium">URL</span>
        <div class="grid gap-3 sm:grid-cols-[minmax(0,110px)_minmax(0,1fr)]">
          <Select.Root type="single" bind:value={method}>
            <Select.Trigger
              class="w-full bg-background font-mono"
              aria-label="HTTP method"
            >
              {method}
            </Select.Trigger>
            <Select.Content>
              {#each methods as item (item)}
                <Select.Item value={item} label={item} />
              {/each}
            </Select.Content>
          </Select.Root>
          <Input
            bind:value={url}
            placeholder="https://example.com/health"
            inputmode="url"
          />
        </div>
      </div>

      <label class="grid gap-2">
        <span class="text-sm font-medium">Check every</span>
        <Select.Root type="single" bind:value={interval}>
          <Select.Trigger class="w-full bg-background">
            {intervals.find((item) => item.value === interval)?.label ??
              "Select interval"}
          </Select.Trigger>
          <Select.Content>
            {#each intervals as item (item.value)}
              <Select.Item value={item.value} label={item.label} />
            {/each}
          </Select.Content>
        </Select.Root>
      </label>

      <div class="grid gap-3">
        <p class="text-sm font-medium">How should we notify you?</p>
        {#if destinations.length === 0}
          <div
            class="rounded-xl border border-dashed px-4 py-6 text-sm text-muted-foreground"
          >
            No destinations yet.
            <a
              href={resolve(
                "/(dashboard)/a/[app_id]/settings/notification-destinations",
                {
                  app_id: page.params.app_id!,
                },
              )}
              class="font-medium text-foreground underline underline-offset-2 hover:text-foreground/80"
              >Add one in settings first.</a
            >
          </div>
        {:else}
          <Select.Root type="multiple" bind:value={selectedDestinationIds}>
            <Select.Trigger class="w-full bg-background text-left">
              {selectedDestinationIds.length === 0
                ? "Select notification destination"
                : `${
                    destinations.find(
                      (destination) =>
                        destination.id === selectedDestinationIds[0],
                    )?.name ?? "Selected destination"
                  }${selectedDestinationIds.length > 1 ? ` + ${selectedDestinationIds.length - 1} more` : ""}`}
            </Select.Trigger>
            <Select.Content>
              {#each destinations as destination (destination.id)}
                <Select.Item value={destination.id} label={destination.name}>
                  <div class="flex min-w-0 items-center gap-2">
                    <span class="truncate">{destination.name}</span>
                    <Badge variant="outline" class="h-4 text-xs">
                      {destination.kind === "webhook"
                        ? "Webhook"
                        : destination.kind === "slack"
                          ? "Slack"
                          : "Email"}
                    </Badge>
                  </div>
                </Select.Item>
              {/each}
            </Select.Content>
          </Select.Root>
        {/if}
      </div>

      <Collapsible.Root
        bind:open={advancedOpen}
        class="grid gap-4 border-t pt-4"
      >
        <Collapsible.Trigger
          class="flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <IconChevronDown
            class={`size-4 transition-transform ${advancedOpen ? "" : "-rotate-90"}`}
          />
          Advanced
        </Collapsible.Trigger>
        <Collapsible.Content class="grid gap-4">
          <div class="grid gap-4 sm:grid-cols-2">
            <label class="grid gap-2">
              <span class="text-sm font-medium">Expected status codes</span>
              <Input
                bind:value={expectedStatus}
                placeholder="200-299"
                class="font-mono"
              />
              <span class="text-xs text-muted-foreground"
                >Comma-separated, ranges allowed.</span
              >
            </label>
            <label class="grid gap-2">
              <span class="text-sm font-medium">Timeout (seconds)</span>
              <Input
                bind:value={timeoutSeconds}
                type="number"
                min="1"
                max="30"
              />
            </label>
          </div>

          <div class="grid gap-2">
            <span class="text-sm font-medium">Keyword</span>
            <div
              class="grid gap-3 sm:grid-cols-[minmax(0,180px)_minmax(0,1fr)]"
            >
              <Select.Root type="single" bind:value={keywordMode}>
                <Select.Trigger
                  class="w-full bg-background"
                  aria-label="Keyword rule"
                >
                  {keywordMode === "contains"
                    ? "Body contains"
                    : "Body doesn't contain"}
                </Select.Trigger>
                <Select.Content>
                  <Select.Item value="contains" label="Body contains" />
                  <Select.Item value="absent" label="Body doesn't contain" />
                </Select.Content>
              </Select.Root>
              <Input bind:value={keyword} placeholder="Optional" />
            </div>
          </div>

          <div class="grid gap-4 sm:grid-cols-3">
            <label class="grid gap-2">
              <span class="text-sm font-medium">Down after</span>
              <Input
                bind:value={failuresToDown}
                type="number"
                min="1"
                max="10"
              />
              <span class="text-xs text-muted-foreground"
                >failed checks in a row</span
              >
            </label>
            <label class="grid gap-2">
              <span class="text-sm font-medium">Up after</span>
              <Input
                bind:value={successesToUp}
                type="number"
                min="1"
                max="10"
              />
              <span class="text-xs text-muted-foreground"
                >passing checks in a row</span
              >
            </label>
            <label class="grid gap-2">
              <span class="text-sm font-medium">Slow after (ms)</span>
              <Input
                bind:value={degradedAfterMs}
                type="number"
                min="100"
                max="30000"
                placeholder="Off"
              />
              <span class="text-xs text-muted-foreground"
                >marks it degraded</span
              >
            </label>
          </div>

          <label class="flex items-center justify-between gap-4">
            <span class="text-sm font-medium">Follow redirects</span>
            <Switch bind:checked={followRedirects} />
          </label>
        </Collapsible.Content>
      </Collapsible.Root>
    </div>

    <Dialog.Footer>
      <Button variant="outline" onclick={() => (open = false)}>Cancel</Button>
      <Button loading={submitting} onclick={submit}>
        {uptimeMonitor ? "Save" : "Create"}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
