<script lang="ts">
  import type { ComponentProps } from "svelte";
  import ChartCard from "@app/routes/(dashboard)/a/[app_id]/overview/_components/chart-card.svelte";

  let props: ComponentProps<typeof ChartCard> = $props();
</script>

<ChartCard
  {...props}
  trend={props.title === "Error rate" && props.trend
    ? { ...props.trend, reverse: true }
    : props.trend}
/>
