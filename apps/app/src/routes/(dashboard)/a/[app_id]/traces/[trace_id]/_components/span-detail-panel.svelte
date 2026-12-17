<script lang="ts">
  import { formatDurationNs } from "@repo/utils";
  import type { PageServerData } from "../$types";
  import TechnologyIcon from "$lib/telemetry/technology-icon.svelte";
  import {
    getSpanTechnology,
    technologyNames,
  } from "$lib/telemetry/technology";
  import DetailCard, {
    toDetailFieldValue,
    type DetailFieldValue,
  } from "../../../_components/detail-card.svelte";
  type SpanRow = PageServerData["spans"][number];

  const KIND_LABELS: Record<number, string> = {
    0: "Unspecified",
    1: "Internal",
    2: "Server",
    3: "Client",
    4: "Producer",
    5: "Consumer",
  };

  const STATUS_META: Record<number, { label: string }> = {
    0: { label: "Unset" },
    1: { label: "OK" },
    2: { label: "Error" },
  };

  const fmtTime = (iso: string): string => {
    return new Date(iso).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      fractionalSecondDigits: 3,
      hour12: false,
    });
  };

  const parseJson = (raw: string): unknown => {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  };

  let {
    span,
    onClose,
  }: {
    span: SpanRow;
    onClose: () => void;
  } = $props();

  const status = $derived(STATUS_META[span.status_code] ?? STATUS_META[0]);
  const technology = $derived(getSpanTechnology(span));
  const events = $derived(parseJson(span.events_json) as unknown[] | null);
  const links = $derived(parseJson(span.links_json) as unknown[] | null);

  const attributeFields = (attributes: Record<string, string>) =>
    Object.entries(attributes).map(([label, value]) => ({
      label,
      value: toDetailFieldValue(value),
    }));

  const overviewFields = $derived.by(() => {
    const fields: { label: string; value: string }[] = [
      {
        label: "Status",
        value: `${status.label}${span.status_message ? ` - ${span.status_message}` : ""}`,
      },
      {
        label: "Kind",
        value: String(KIND_LABELS[span.kind] ?? span.kind),
      },
      {
        label: "Duration",
        value: formatDurationNs(Number(span.duration_ns)),
      },
      {
        label: "Start",
        value: fmtTime(span.start_time),
      },
      {
        label: "End",
        value: fmtTime(span.end_time),
      },
      {
        label: "Trace ID",
        value: span.trace_id,
      },
    ];

    if (span.parent_span_id) {
      fields.push({
        label: "Parent",
        value: span.parent_span_id,
      });
    }

    if (span.service_name) {
      fields.push({
        label: "Service",
        value: span.service_name,
      });
    }

    if (span.deployment_environment) {
      fields.push({
        label: "Environment",
        value: span.deployment_environment,
      });
    }

    if (span.scope_name) {
      fields.push({
        label: "Scope",
        value: `${span.scope_name}${span.scope_version ? ` @ ${span.scope_version}` : ""}`,
      });
    }

    return fields.map(({ label, value }) => ({
      label,
      value: { type: "text", value } satisfies DetailFieldValue,
    }));
  });
</script>

<div
  data-testid="span-detail-panel"
  class="relative flex h-full min-h-0 w-full flex-col gap-3 overflow-x-hidden overflow-y-auto bg-background p-3 pt-1"
>
  {#if technology}
    <div class="flex items-center gap-2 py-2 text-xs text-secondary-foreground">
      <TechnologyIcon {technology} />{technologyNames[technology]}
    </div>
  {/if}
  <DetailCard title="Overview" variant="multiple" value={overviewFields} />
  <DetailCard
    title="Span attributes"
    variant="multiple"
    value={attributeFields(span.span_attributes)}
  />
  <DetailCard
    title="Resource attributes"
    variant="multiple"
    value={attributeFields(span.resource_attributes)}
  />
  <DetailCard
    title="Scope attributes"
    variant="multiple"
    value={attributeFields(span.scope_attributes)}
  />

  {#if events && events.length > 0}
    <DetailCard title="Events" variant="json" value={events} />
  {/if}

  {#if links && links.length > 0}
    <DetailCard title="Links" variant="json" value={links} />
  {/if}
</div>
