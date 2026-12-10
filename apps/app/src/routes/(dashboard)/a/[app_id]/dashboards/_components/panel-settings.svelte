<script lang="ts">
  import {
    dashboardPanelSchema,
    type DashboardPanel,
  } from "$lib/dashboards/schema";
  import { isAdditivePanel } from "$lib/dashboards/presentation";
  import { FieldError } from "@repo/components/ui/field";
  import { Input } from "@repo/components/ui/input";
  import { Label } from "@repo/components/ui/label";
  import { Textarea } from "@repo/components/ui/textarea";
  import PanelFilterField from "./panel-filter-field.svelte";
  import SelectField from "./select-field.svelte";
  let {
    panel,
    onchange,
    showErrors = false,
  }: {
    panel: DashboardPanel;
    showErrors?: boolean;
    onchange: (patch: Partial<DashboardPanel>) => void;
  } = $props();
  const id = $props.id();
  const validation = $derived(dashboardPanelSchema.safeParse(panel));
  const errors = $derived(
    showErrors && !validation.success ? validation.error.issues : [],
  );
</script>

<div class="space-y-5 p-4" data-testid="panel-settings">
  {#if errors.length}<FieldError
      errors={errors.map((issue) => ({
        message: `${String(issue.path[0] ?? "Panel")}: ${issue.message}`,
      }))}
    />{/if}
  <h3 class="text-xs font-medium text-muted-foreground">Panel</h3>
  <div class="space-y-2">
    <Label for={`${id}-title`}>Title</Label><Input
      id={`${id}-title`}
      value={panel.title}
      maxlength={120}
      aria-invalid={showErrors &&
        errors.some((issue) => issue.path[0] === "title")}
      oninput={(event) => onchange({ title: event.currentTarget.value })}
    />
  </div>
  {#if panel.visualization === "text"}
    <div class="space-y-2">
      <Label for={`${id}-text`}>Text</Label><Textarea
        id={`${id}-text`}
        value={panel.text}
        rows={8}
        maxlength={10000}
        oninput={(event) => onchange({ text: event.currentTarget.value })}
      />
    </div>
  {:else}
    <h3 class="border-t pt-4 text-xs font-medium text-muted-foreground">
      Data
    </h3>
    {#if panel.visualization !== "logs"}<SelectField
        label="Data source"
        value={panel.source}
        options={[
          { value: "traces", label: "Traces" },
          { value: "logs", label: "Logs" },
          { value: "metrics", label: "Metrics" },
          { value: "incidents", label: "Incidents" },
          ...(["stat", "table", "bar", "donut"].includes(panel.visualization)
            ? [{ value: "heartbeats", label: "Heartbeat monitors (current)" }]
            : []),
        ]}
        onchange={(value) =>
          onchange({
            source: value as DashboardPanel["source"],
            measure: value === "metrics" ? "value" : "count",
            aggregation:
              value === "metrics" && panel.visualization === "donut"
                ? "sum"
                : "avg",
            groupBy: "none",
            status: undefined,
            metricState: undefined,
            metricTransform: undefined,
            traceScope: undefined,
          })}
      />{/if}
    {#if panel.source === "metrics"}
      <PanelFilterField
        {panel}
        field="metricName"
        label="Metric name"
        onchange={(value) => onchange({ metricName: value })}
      />
      <PanelFilterField
        {panel}
        field="metricState"
        label="Metric state"
        onchange={(value) => onchange({ metricState: value })}
      />
      <SelectField
        label="Value transform"
        value={panel.metricTransform ?? "none"}
        options={[
          { value: "none", label: "None" },
          { value: "percent", label: "Ratio to percent" },
          { value: "cpu_busy", label: "Busy CPU from idle ratio" },
        ].filter(
          (option) =>
            panel.visualization !== "donut" || option.value === "none",
        )}
        onchange={(value) =>
          onchange({
            metricTransform: value as DashboardPanel["metricTransform"],
          })}
      />
    {:else if panel.visualization !== "logs" && ["traces", "logs"].includes(panel.source)}
      <SelectField
        label="Measure"
        value={panel.measure}
        options={[
          {
            value: "count",
            label: panel.source === "traces" ? "Span count" : "Log count",
          },
          { value: "error_rate", label: "Error rate" },
          ...(panel.source === "traces"
            ? [
                { value: "duration", label: "Duration" },
                { value: "input_tokens", label: "Input tokens" },
                { value: "output_tokens", label: "Output tokens" },
                { value: "total_tokens", label: "Total tokens" },
                {
                  value: "input_output_ratio",
                  label: "Input/output token ratio",
                },
                { value: "success_rate", label: "Successful request rate" },
              ]
            : []),
        ].filter(
          (option) =>
            panel.visualization !== "donut" ||
            isAdditivePanel({ ...panel, measure: option.value }),
        )}
        onchange={(value) =>
          onchange({
            measure: value as DashboardPanel["measure"],
            aggregation: value.endsWith("_tokens")
              ? "sum"
              : value === "duration"
                ? "p95"
                : "avg",
          })}
      />
    {/if}
    {#if panel.measure === "duration" || panel.measure === "value"}
      <SelectField
        label="Aggregation"
        value={panel.aggregation}
        options={[
          { value: "avg", label: "Average" },
          { value: "min", label: "Minimum" },
          { value: "max", label: "Maximum" },
          ...(panel.source === "traces"
            ? [
                { value: "p50", label: "p50" },
                { value: "p95", label: "p95" },
                { value: "p99", label: "p99" },
              ]
            : [
                { value: "sum", label: "Sum" },
                { value: "rate_per_sec", label: "Counter rate per second" },
              ]),
        ].filter(
          (option) =>
            panel.visualization !== "donut" ||
            ["sum", "rate_per_sec"].includes(option.value),
        )}
        onchange={(value) =>
          onchange({ aggregation: value as DashboardPanel["aggregation"] })}
      />
    {/if}
    {#if ["traces", "logs", "metrics"].includes(panel.source)}
      <PanelFilterField
        {panel}
        field="service"
        label="Service"
        onchange={(value) => onchange({ service: value })}
      />
      <PanelFilterField
        {panel}
        field="environment"
        label="Environment"
        onchange={(value) => onchange({ environment: value })}
      />
    {/if}
    {#if panel.source === "traces"}
      <SelectField
        label="Span scope"
        value={panel.traceScope ?? "all"}
        options={[
          { value: "all", label: "All spans" },
          { value: "server", label: "HTTP server requests" },
          { value: "ai", label: "AI model calls" },
        ]}
        onchange={(value) =>
          onchange({ traceScope: value as DashboardPanel["traceScope"] })}
      />
    {/if}
    {#if panel.source === "incidents" || panel.source === "heartbeats"}
      <SelectField
        label="Status"
        value={panel.status ?? "all"}
        options={[
          { value: "all", label: "All statuses" },
          ...(panel.source === "incidents"
            ? [
                { value: "open", label: "Open" },
                { value: "resolved", label: "Resolved" },
                { value: "dismissed", label: "Dismissed" },
              ]
            : [
                { value: "healthy", label: "Healthy" },
                { value: "grace", label: "Running late" },
                { value: "missed", label: "Missed" },
                {
                  value: "never_received",
                  label: "Waiting for first check-in",
                },
                { value: "paused", label: "Paused" },
              ]),
        ]}
        onchange={(value) =>
          onchange({
            status:
              value === "all" ? undefined : (value as DashboardPanel["status"]),
          })}
      />
    {/if}
    {#if panel.visualization !== "logs"}
      {#if panel.source === "traces"}
        <PanelFilterField
          {panel}
          field="model"
          label="Model"
          onchange={(value) => onchange({ model: value })}
        />
        <PanelFilterField
          {panel}
          field="provider"
          label="Provider"
          onchange={(value) => onchange({ provider: value })}
        />
      {/if}
      <SelectField
        label="Group by"
        value={panel.groupBy}
        options={[
          { value: "none", label: "None" },
          ...(["traces", "logs", "metrics"].includes(panel.source)
            ? [{ value: "service", label: "Service" }]
            : [{ value: "status", label: "Status" }]),
          ...(panel.source === "logs"
            ? [{ value: "severity", label: "Severity" }]
            : []),
          ...(panel.source === "traces"
            ? [
                { value: "model", label: "Model" },
                { value: "provider", label: "Provider" },
                { value: "endpoint", label: "HTTP endpoint" },
                { value: "http_status", label: "HTTP status code" },
              ]
            : []),
          ...(panel.source === "metrics"
            ? [{ value: "host", label: "Host" }]
            : []),
        ]}
        onchange={(value) =>
          onchange({ groupBy: value as DashboardPanel["groupBy"] })}
      />
      <h3 class="border-t pt-4 text-xs font-medium text-muted-foreground">
        Display
      </h3>
      <SelectField
        label="Unit"
        value={panel.unit}
        options={[
          { value: "auto", label: "Auto" },
          { value: "tokens", label: "Tokens" },
          { value: "ms", label: "Milliseconds" },
          { value: "s", label: "Seconds" },
          { value: "%", label: "Percent" },
          { value: "bytes", label: "Bytes" },
          { value: "bytes/s", label: "Bytes per second" },
        ]}
        onchange={(value) =>
          onchange({ unit: value as DashboardPanel["unit"] })}
      />
      {#if panel.visualization === "gauge"}
        <div class="space-y-2">
          <Label for={`${id}-gauge-min`}>Gauge minimum</Label>
          <Input
            id={`${id}-gauge-min`}
            type="number"
            step="any"
            value={panel.gaugeMin ?? 0}
            oninput={(event) => {
              if (Number.isFinite(event.currentTarget.valueAsNumber))
                onchange({ gaugeMin: event.currentTarget.valueAsNumber });
            }}
          />
        </div>
        <div class="space-y-2">
          <Label for={`${id}-gauge-max`}>Gauge maximum</Label>
          <Input
            id={`${id}-gauge-max`}
            type="number"
            step="any"
            value={panel.gaugeMax ?? 100}
            aria-invalid={(panel.gaugeMax ?? 100) <= (panel.gaugeMin ?? 0)}
            aria-describedby={`${id}-gauge-error`}
            oninput={(event) => {
              if (Number.isFinite(event.currentTarget.valueAsNumber))
                onchange({ gaugeMax: event.currentTarget.valueAsNumber });
            }}
          />
          {#if (panel.gaugeMax ?? 100) <= (panel.gaugeMin ?? 0)}<FieldError
              id={`${id}-gauge-error`}
              >Maximum must be greater than minimum.</FieldError
            >{/if}
        </div>
      {/if}
    {/if}
  {/if}
</div>
