<script lang="ts">
  import { settleCommand } from "$lib/utils/settle-command";
  import { invalidateAll } from "$app/navigation";
  import { page } from "$app/state";
  import { resolve } from "$app/paths";
  import {
    dismissIncidentCommand,
    resolveIncidentCommand,
  } from "$lib/api/incidents.remote";
  import { Button } from "@repo/components/ui/button";
  import * as Dialog from "@repo/components/ui/dialog";
  import * as Select from "@repo/components/ui/select";
  import * as Table from "@repo/components/ui/table";
  import { Textarea } from "@repo/components/ui/textarea";
  import { toast } from "@repo/components/ui/sonner";
  import { formatDuration } from "@repo/utils";
  import { createNowStore } from "$lib/stores/now";
  import { Label } from "@repo/components/ui/label";
  import { IconArrowUpRight, IconCheck } from "@tabler/icons-svelte";

  import DeploymentAuthor from "../../deployments/_components/deployment-author.svelte";
  import PageContainer from "../../_components/page-container/page-container.svelte";

  let { data } = $props();

  let resolving = $state(false);
  let dismissing = $state(false);
  let dismissDialogOpen = $state(false);
  let dismissReason = $state<
    "expected" | "false_positive" | "not_actionable" | "other"
  >("expected");
  let dismissReasonText = $state("");

  const nowStore = createNowStore();
  const incident = $derived(data.incident);
  const snapshot = $derived(
    (incident.sourceSnapshot ?? {}) as Record<string, unknown>,
  );
  const sourceTypeLabel = {
    alert: "Alert",
    heartbeat: "Heartbeat",
    uptime: "Uptime",
  } as const;
  const eventLabels: Record<string, string> = {
    "incident.opened": "Incident opened",
    "incident.resolved": "Incident resolved",
    "incident.dismissed": "Incident dismissed",
    "alert.fired": "Alert triggered",
    "heartbeat.missed": "Heartbeat missed",
    "heartbeat.recovered": "Heartbeat recovered",
    "uptime.down": "Monitor down",
    "uptime.recovered": "Monitor recovered",
    "alert.opened": "Alert opened",
    "alert.renotified": "Alert reminder",
    "alert.resolved": "Alert resolved",
    "destination.test": "Test notification",
  };

  const formatTime = (value: Date | string) =>
    new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).format(new Date(value));

  const incidentWindow = $derived.by(() => {
    const start = new Date(new Date(incident.openedAt).getTime() - 10 * 60_000);
    const terminal = incident.resolvedAt ?? incident.dismissedAt;
    const end = terminal
      ? new Date(new Date(terminal).getTime() + 10 * 60_000)
      : new Date();

    return { start, end };
  });

  const metricsHref = $derived(
    `/a/${page.params.app_id}/metrics?start=${encodeURIComponent(
      incidentWindow.start.toISOString(),
    )}&end=${encodeURIComponent(incidentWindow.end.toISOString())}`,
  );
  const logsHref = $derived(
    `/a/${page.params.app_id}/logs?start=${encodeURIComponent(
      incidentWindow.start.toISOString(),
    )}&end=${encodeURIComponent(incidentWindow.end.toISOString())}`,
  );
  const tracesHref = $derived(
    `/a/${page.params.app_id}/traces?start=${encodeURIComponent(
      incidentWindow.start.toISOString(),
    )}&end=${encodeURIComponent(incidentWindow.end.toISOString())}`,
  );
  const deploymentsHref = $derived(
    `/a/${page.params.app_id}/deployments?start=${encodeURIComponent(
      new Date(
        new Date(incident.openedAt).getTime() - 2 * 60 * 60_000,
      ).toISOString(),
    )}&end=${encodeURIComponent(incidentWindow.end.toISOString())}`,
  );

  const sourceName = $derived.by(() => {
    if (incident.sourceType === "alert") {
      return String(snapshot.ruleName ?? incident.title);
    }

    if (incident.sourceType === "heartbeat") {
      return String(snapshot.heartbeatName ?? incident.title);
    }

    if (incident.sourceType === "uptime") {
      return String(snapshot.monitorName ?? incident.title);
    }

    return incident.title;
  });

  const durationSeconds = $derived.by(() => {
    const end = incident.resolvedAt ?? incident.dismissedAt ?? $nowStore;
    return Math.max(
      0,
      Math.floor(
        (new Date(end).getTime() - new Date(incident.openedAt).getTime()) /
          1000,
      ),
    );
  });

  const explanation = $derived.by(() => {
    if (incident.sourceType === "heartbeat") {
      return `${snapshot.heartbeatName ?? incident.title} missed its expected check-in window. Expected every ${formatDuration(Number(snapshot.expectedEverySeconds ?? 0))} with a ${formatDuration(Number(snapshot.graceSeconds ?? 0))} grace period.`;
    }

    const comparator = String(snapshot.comparator ?? ">");
    const threshold = snapshot.threshold ?? "unknown";
    const observed = incident.lastObservedValue ?? "unknown";
    const windowMinutes = snapshot.windowMinutes ?? "unknown";
    return `${snapshot.ruleName ?? incident.title} crossed its threshold for ${windowMinutes} minutes. Current value is ${observed} and the configured threshold is ${comparator} ${threshold}.`;
  });

  const timelineItems = $derived.by(() => {
    const eventItems = data.events.map((event) => ({
      id: event.id,
      occurredAt: new Date(event.occurredAt),
      label: eventLabels[event.eventType] ?? event.eventType,
      tone:
        event.eventType === "incident.resolved" ||
        event.eventType === "heartbeat.recovered" ||
        event.eventType === "uptime.recovered"
          ? "healthy"
          : event.eventType === "incident.dismissed"
            ? "muted"
            : "critical",
      detail:
        typeof event.metadata?.observedValue === "number"
          ? `Value ${event.metadata.observedValue}`
          : null,
    }));
    const deliveryItems = data.deliveries.map((delivery) => ({
      id: delivery.id,
      occurredAt: new Date(delivery.createdAt),
      label:
        delivery.status === "succeeded"
          ? "Notification sent"
          : delivery.status === "failed"
            ? "Notification failed"
            : "Notification queued",
      tone: delivery.status === "failed" ? "critical" : "muted",
      detail: delivery.destinationName
        ? `${delivery.destinationName} · ${eventLabels[delivery.eventType] ?? delivery.eventType}`
        : (eventLabels[delivery.eventType] ?? delivery.eventType),
    }));

    return [...eventItems, ...deliveryItems].sort(
      (left, right) => left.occurredAt.getTime() - right.occurredAt.getTime(),
    );
  });

  const resolveIncident = async () => {
    resolving = true;
    const result = await settleCommand(resolveIncidentCommand(incident.id));
    resolving = false;

    if (!result.success) {
      toast.error(result.error);
      return;
    }

    await invalidateAll();
    toast.success("Incident resolved.");
  };

  const dismiss = async () => {
    dismissing = true;
    const result = await settleCommand(
      dismissIncidentCommand({
        id: incident.id,
        reason: dismissReason,
        reasonText: dismissReason === "other" ? dismissReasonText : undefined,
      }),
    );
    dismissing = false;

    if (!result.success) {
      toast.error(result.error);
      return;
    }

    dismissDialogOpen = false;
    await invalidateAll();
    toast.success("Incident dismissed.");
  };
</script>

<PageContainer
  title="Incident detail"
  back={{ href: `/a/${page.params.app_id}/incidents`, title: "Incidents" }}
  contentClass="px-4 py-6 sm:px-6 sm:py-7"
  scout={{
    kind: "incident",
    resourceId: incident.id,
    label: incident.title,
    metadata: { severity: incident.severity, status: incident.status },
  }}
>
  <div
    class="flex w-full max-w-5xl flex-col gap-8"
    data-testid="incident-detail"
  >
    <section class="space-y-5" aria-label="Incident summary">
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div class="min-w-0 flex-1 space-y-3">
          <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <span class="inline-flex items-center gap-2 font-medium">
              <span
                class={`size-2 rounded-full ${incident.status === "open" ? "bg-destructive" : incident.status === "resolved" ? "bg-emerald-500" : "bg-muted-foreground/50"}`}
              ></span>
              {incident.status === "open"
                ? "Open incident"
                : incident.status === "resolved"
                  ? "Resolved"
                  : "Dismissed"}
            </span>
            <span
              class={`capitalize ${incident.severity === "critical" ? "text-destructive" : incident.severity === "warning" ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground"}`}
            >
              {incident.severity}
            </span>
          </div>
          <h2
            class="text-xl font-semibold tracking-tight break-words sm:text-2xl"
          >
            {incident.title}
          </h2>
          <p class="max-w-2xl text-sm leading-relaxed text-muted-foreground">
            {explanation}
          </p>
        </div>
        {#if incident.status === "open"}
          <div class="flex shrink-0 items-center gap-2">
            <Button
              variant="outline"
              data-testid="dismiss-incident"
              onclick={() => {
                dismissReason = "expected";
                dismissReasonText = "";
                dismissDialogOpen = true;
              }}>Dismiss</Button
            >
            <Button
              loading={resolving}
              onclick={resolveIncident}
              data-testid="resolve-incident"
            >
              <IconCheck data-slot="button-icon" /> Resolve
            </Button>
          </div>
        {/if}
      </div>

      <dl
        class="grid grid-cols-2 gap-x-6 gap-y-4 border-y py-5 text-sm sm:flex sm:flex-wrap sm:gap-x-10"
      >
        <div class="space-y-1">
          <dt class="text-muted-foreground">Duration</dt>
          <dd class="font-medium tabular-nums">
            {formatDuration(durationSeconds)}
          </dd>
        </div>
        <div class="space-y-1">
          <dt class="text-muted-foreground">Started</dt>
          <dd class="tabular-nums">{formatTime(incident.openedAt)}</dd>
        </div>
        {#if incident.resolvedAt ?? incident.dismissedAt}
          <div class="space-y-1">
            <dt class="text-muted-foreground">
              {incident.resolvedAt ? "Resolved" : "Dismissed"}
            </dt>
            <dd class="tabular-nums">
              {formatTime((incident.resolvedAt ?? incident.dismissedAt)!)}
            </dd>
          </div>
        {/if}
        <div class="min-w-0 space-y-1">
          <dt class="text-muted-foreground">Affected</dt>
          <dd class="break-words">
            {incident.entityName || incident.entityId || "—"}
          </dd>
        </div>
      </dl>
    </section>

    <div
      class="grid items-start gap-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-10"
    >
      <section aria-label="Timeline" data-testid="incident-timeline">
        <h2 class="mb-5 text-sm font-medium">Timeline</h2>
        <ol>
          {#each timelineItems as item (item.id)}
            <li class="group relative flex gap-3 pb-6 last:pb-0">
              <div class="relative flex w-3 shrink-0 justify-center">
                <span
                  class="absolute top-2 -bottom-6 w-px bg-border group-last:hidden"
                ></span>
                <span
                  class={`relative mt-1.5 size-2 rounded-full ring-4 ring-background ${item.tone === "healthy" ? "bg-emerald-500" : item.tone === "critical" ? "bg-destructive" : "bg-muted-foreground/40"}`}
                ></span>
              </div>
              <div class="min-w-0 flex-1 space-y-1">
                <div
                  class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"
                >
                  <p class="text-sm">{item.label}</p>
                  <time
                    datetime={item.occurredAt.toISOString()}
                    class="text-xs text-muted-foreground tabular-nums"
                    >{formatTime(item.occurredAt)}</time
                  >
                </div>
                {#if item.detail}
                  <p class="text-sm break-words text-muted-foreground">
                    {item.detail}
                  </p>
                {/if}
              </div>
            </li>
          {:else}
            <li class="text-sm text-muted-foreground">No activity recorded.</li>
          {/each}
        </ol>
      </section>

      <div class="min-w-0 space-y-8">
        <section aria-label="Incident details">
          <h2 class="mb-4 text-sm font-medium">Details</h2>
          <dl class="space-y-4 text-sm">
            <div class="flex items-start justify-between gap-4">
              <dt class="shrink-0 text-muted-foreground">
                {sourceTypeLabel[incident.sourceType]}
              </dt>
              <dd class="min-w-0 text-right">
                <a
                  href={resolve(
                    `/a/${page.params.app_id}/${incident.sourceType === "alert" ? "alerts" : incident.sourceType === "uptime" ? "uptime" : "heartbeats"}/${incident.sourceId}`,
                  )}
                  class="inline-flex max-w-full items-start gap-1 underline-offset-4 hover:underline"
                >
                  <span class="min-w-0 break-words">{sourceName}</span>
                  <IconArrowUpRight
                    class="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
                  />
                </a>
              </dd>
            </div>
            {#if incident.sourceType === "heartbeat"}
              <div class="flex justify-between gap-4">
                <dt class="text-muted-foreground">Expected every</dt>
                <dd>
                  {formatDuration(Number(snapshot.expectedEverySeconds ?? 0))}
                </dd>
              </div>
              <div class="flex justify-between gap-4">
                <dt class="text-muted-foreground">Grace period</dt>
                <dd>{formatDuration(Number(snapshot.graceSeconds ?? 0))}</dd>
              </div>
              <div class="flex justify-between gap-4">
                <dt class="shrink-0 text-muted-foreground">Last check-in</dt>
                <dd class="text-right tabular-nums">
                  {snapshot.lastCheckInAt
                    ? formatTime(String(snapshot.lastCheckInAt))
                    : "Never"}
                </dd>
              </div>
            {:else}
              <div class="flex justify-between gap-4">
                <dt class="text-muted-foreground">Threshold</dt>
                <dd>
                  {String(snapshot.comparator ?? ">")}
                  {String(snapshot.threshold ?? "—")}
                </dd>
              </div>
              <div class="flex justify-between gap-4">
                <dt class="text-muted-foreground">Last observed value</dt>
                <dd>{incident.lastObservedValue ?? "—"}</dd>
              </div>
              <div class="flex justify-between gap-4">
                <dt class="text-muted-foreground">Evaluation window</dt>
                <dd>
                  {snapshot.windowMinutes
                    ? `${snapshot.windowMinutes} min`
                    : "—"}
                </dd>
              </div>
            {/if}
            {#if incident.dismissedReason}
              <div class="flex justify-between gap-4">
                <dt class="shrink-0 text-muted-foreground">Dismissal reason</dt>
                <dd class="text-right break-words first-letter:uppercase">
                  {incident.dismissedReasonText ||
                    incident.dismissedReason.replaceAll("_", " ")}
                </dd>
              </div>
            {/if}
          </dl>
        </section>

        <section class="border-t pt-5" aria-label="Related signals">
          <h2 class="mb-3 text-sm font-medium">Related signals</h2>
          <div class="flex flex-wrap gap-2">
            <Button href={logsHref} variant="outline" size="sm"
              >Logs <IconArrowUpRight data-slot="button-icon" /></Button
            >
            <Button href={tracesHref} variant="outline" size="sm"
              >Traces <IconArrowUpRight data-slot="button-icon" /></Button
            >
            <Button href={metricsHref} variant="outline" size="sm"
              >Metrics <IconArrowUpRight data-slot="button-icon" /></Button
            >
            <Button href={deploymentsHref} variant="outline" size="sm"
              >Deployments <IconArrowUpRight data-slot="button-icon" /></Button
            >
          </div>
        </section>

        {#if (data.recentDeployments?.length ?? 0) > 0}
          <section class="border-t pt-5" aria-label="Recent deployments">
            <div class="mb-3 flex items-baseline justify-between gap-2">
              <h2 class="text-sm font-medium">Recent deployments</h2>
              <span class="text-xs text-muted-foreground">Within 2h before</span
              >
            </div>
            <div class="divide-y">
              {#each data.recentDeployments as dep (dep.id)}
                {@const minutesBefore = Math.max(
                  0,
                  Math.round(
                    (new Date(incident.openedAt).getTime() -
                      new Date(dep.deployedAt).getTime()) /
                      60_000,
                  ),
                )}
                <a
                  href={resolve(
                    `/a/${page.params.app_id}/deployments/${dep.id}`,
                  )}
                  class="flex items-start justify-between gap-3 py-2.5 text-sm transition-colors hover:bg-muted/50"
                >
                  <div class="min-w-0 space-y-1">
                    <div class="flex flex-wrap items-center gap-2">
                      <span
                        class={`size-1.5 shrink-0 rounded-full ${dep.status === "success" ? "bg-emerald-500" : dep.status === "failed" ? "bg-destructive" : dep.status === "in_progress" ? "bg-amber-500" : "bg-muted-foreground/50"}`}
                      ></span>
                      <span class="font-medium">{dep.version}</span>
                      <span class="text-xs text-muted-foreground">
                        {dep.service} · {dep.environment}
                      </span>
                    </div>
                    {#if dep.author || dep.authorAvatarUrl}
                      <div class="text-xs text-muted-foreground">
                        <DeploymentAuthor
                          author={dep.author}
                          avatarUrl={dep.authorAvatarUrl}
                          size="xs"
                        />
                      </div>
                    {/if}
                  </div>
                  <span
                    class="shrink-0 text-xs text-muted-foreground tabular-nums"
                    title={formatTime(dep.deployedAt)}
                  >
                    {minutesBefore < 1
                      ? "<1m before"
                      : `${minutesBefore}m before`}
                  </span>
                </a>
              {/each}
            </div>
          </section>
        {/if}
      </div>
    </div>

    <section class="min-w-0 border-t pt-6" aria-label="Notification history">
      <h2 class="mb-3 text-sm font-medium">Notification history</h2>
      {#if data.deliveries.length === 0}
        <p class="py-3 text-sm text-muted-foreground">
          No notifications recorded.
        </p>
      {:else}
        <Table.Root>
          <Table.Header>
            <Table.Row>
              <Table.Head class="pl-0">Destination</Table.Head>
              <Table.Head>Event</Table.Head>
              <Table.Head>Status</Table.Head>
              <Table.Head class="pr-0 text-right">Time</Table.Head>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {#each data.deliveries as delivery (delivery.id)}
              <Table.Row>
                <Table.Cell class="pl-0"
                  >{delivery.destinationName ??
                    "Unknown destination"}</Table.Cell
                >
                <Table.Cell
                  >{eventLabels[delivery.eventType] ??
                    delivery.eventType}</Table.Cell
                >
                <Table.Cell>
                  <span
                    class="inline-flex items-center gap-2 whitespace-nowrap"
                  >
                    <span
                      class={`size-1.5 rounded-full ${delivery.status === "succeeded" ? "bg-emerald-500" : delivery.status === "failed" ? "bg-destructive" : "bg-muted-foreground/40"}`}
                    ></span>
                    {delivery.status === "succeeded"
                      ? "Sent"
                      : delivery.status === "failed"
                        ? "Failed"
                        : "Queued"}
                  </span>
                </Table.Cell>
                <Table.Cell
                  class="pr-0 text-right whitespace-nowrap text-muted-foreground tabular-nums"
                  >{formatTime(
                    delivery.deliveredAt ??
                      delivery.lastAttemptAt ??
                      delivery.createdAt,
                  )}</Table.Cell
                >
              </Table.Row>
            {/each}
          </Table.Body>
        </Table.Root>
      {/if}
    </section>
  </div>
</PageContainer>

<Dialog.Root bind:open={dismissDialogOpen}>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>Dismiss incident</Dialog.Title>
    </Dialog.Header>

    <div class="grid gap-4 py-2">
      <div class="grid gap-2">
        <Label for="dismiss-reason">Reason</Label>
        <Select.Root
          type="single"
          value={dismissReason}
          onValueChange={(value) => {
            if (value) {
              dismissReason = value as typeof dismissReason;
            }
          }}
        >
          <Select.Trigger id="dismiss-reason" class="bg-background">
            {dismissReason === "expected"
              ? "Expected"
              : dismissReason === "false_positive"
                ? "False positive"
                : dismissReason === "not_actionable"
                  ? "Not actionable"
                  : "Other"}
          </Select.Trigger>
          <Select.Content>
            <Select.Item value="expected" label="Expected" />
            <Select.Item value="false_positive" label="False positive" />
            <Select.Item value="not_actionable" label="Not actionable" />
            <Select.Item value="other" label="Other" />
          </Select.Content>
        </Select.Root>
      </div>

      {#if dismissReason === "other"}
        <div class="grid gap-2">
          <Label for="dismiss-reason-details">Reason details</Label>
          <Textarea
            id="dismiss-reason-details"
            bind:value={dismissReasonText}
            rows={4}
          />
        </div>
      {/if}
    </div>

    <Dialog.Footer>
      <Button variant="outline" onclick={() => (dismissDialogOpen = false)}>
        Cancel
      </Button>
      <Button loading={dismissing} onclick={dismiss}>Dismiss incident</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
