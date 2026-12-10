<script lang="ts">
  import { getLogFilterValueSuggestionsQuery } from "$lib/api/logs.remote";
  import { getAlertMetricOptionsQuery } from "$lib/api/metrics.remote";
  import { getTraceFilterValueSuggestionsQuery } from "$lib/api/traces.remote";
  import SearchValueInput from "$lib/components/search-value-input.svelte";
  import type { DashboardPanel } from "$lib/dashboards/schema";
  import { Label } from "@repo/components/ui/label";

  let {
    panel,
    field,
    label,
    onchange,
  }: {
    panel: DashboardPanel;
    field:
      | "service"
      | "environment"
      | "model"
      | "provider"
      | "metricName"
      | "metricState";
    label: string;
    onchange: (value: string) => void;
  } = $props();
  const id = $props.id();

  const loadOptions = async (query: string) => {
    if (panel.source === "metrics") {
      if (field !== "metricName" && !panel.metricName)
        return { success: true as const, data: { values: [] } };
      const result = await getAlertMetricOptionsQuery({
        kind:
          field === "metricName"
            ? "metrics"
            : field === "metricState"
              ? "attributeValues"
              : field === "service"
                ? "services"
                : "environments",
        metricName: panel.metricName || undefined,
        attributeKey: field === "metricState" ? "state" : undefined,
        query,
        limit: 100,
      }).run();
      if (!result.success) return result;
      return {
        success: true as const,
        data: {
          values: result.data.values
            .filter(
              ({ value }) =>
                field !== "metricName" || !value.startsWith("$request."),
            )
            .map(({ value }) => ({ value })),
        },
      };
    }

    if (panel.source === "logs") {
      const result = await getLogFilterValueSuggestionsQuery({
        attribute:
          field === "service" ? "service.name" : "deployment.environment",
        query,
        limit: 100,
      }).run();
      if (!result.success) return result;
      return {
        success: true as const,
        data: { values: result.data.values.map(({ value }) => ({ value })) },
      };
    }

    const results = await Promise.all(
      (field === "model"
        ? ["span.gen_ai.request.model", "span.gen_ai.response.model"]
        : [
            field === "service"
              ? "service.name"
              : field === "environment"
                ? "deployment.environment"
                : "span.gen_ai.provider.name",
          ]
      ).map((attribute) =>
        getTraceFilterValueSuggestionsQuery({
          attribute,
          query,
          limit: 100,
        }).run(),
      ),
    );
    const failed = results.find((result) => !result.success);
    if (failed && !failed.success) return failed;
    return {
      success: true as const,
      data: {
        values: [
          ...new Set(
            results.flatMap((result) =>
              result.success
                ? result.data.values.map(({ value }) => value)
                : [],
            ),
          ),
        ]
          .sort()
          .map((value) => ({ value })),
      },
    };
  };
</script>

<div class="space-y-2">
  <Label for={id}>{label}</Label>
  <SearchValueInput
    inputId={id}
    {label}
    placeholder={field === "metricName"
      ? "Search metrics..."
      : `All ${{ service: "services", environment: "environments", model: "models", provider: "providers", metricName: "metrics", metricState: "states" }[field]}`}
    multiple={false}
    values={panel[field] ? [panel[field]!] : []}
    sourceKey={`${panel.id}:${panel.source}:${field}:${panel.metricName}`}
    {loadOptions}
    onSelect={({ value }) => onchange(value)}
    onClear={() => onchange("")}
    emptyMessage={panel.source === "metrics" &&
    field !== "metricName" &&
    !panel.metricName
      ? "Choose a metric first."
      : "No matching values found in this app."}
  />
</div>
