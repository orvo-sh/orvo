<script lang="ts">
  import { goto } from "$app/navigation";
  import { navigating, page } from "$app/state";
  import { getServiceGraphQuery } from "$lib/api/traces.remote";
  import type { TimeFilter } from "$lib/core/time-filter";
  import { toast } from "@repo/components/ui/sonner";
  import ServiceMap from "./_components/service-map.svelte";

  let { data } = $props();
  let graph = $derived(data.graph);
  let refreshing = $state(false);

  const changeTime = async (time: TimeFilter) => {
    const url = new URL(page.url);
    for (const key of ["preset", "t", "start", "end"])
      url.searchParams.delete(key);
    if (time.kind === "preset") url.searchParams.set("preset", time.preset);
    else {
      url.searchParams.set("start", time.start);
      url.searchParams.set("end", time.end);
    }
    // Same-route query update built from the current URL.
    // eslint-disable-next-line svelte/no-navigation-without-resolve
    await goto(url, { keepFocus: true, noScroll: true });
  };
  const refresh = async () => {
    if (refreshing) return;
    refreshing = true;
    const time = data.time;
    try {
      const query = getServiceGraphQuery({ time });
      await query.refresh();
      const result = await query;
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      if (time === data.time) graph = result.data;
    } catch {
      toast.error("Couldn't refresh the service map. Try again.");
    } finally {
      refreshing = false;
    }
  };
</script>

<svelte:head><title>Service map · Orvo</title></svelte:head>
<ServiceMap
  {graph}
  time={data.time}
  loading={refreshing || !!navigating.to}
  onTimeChange={changeTime}
  onRefresh={refresh}
/>
