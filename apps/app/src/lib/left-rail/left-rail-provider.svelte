<script lang="ts">
  import { page } from "$app/state";
  import * as Sidebar from "@repo/components/ui/sidebar";
  import type { Snippet } from "svelte";
  import { setLeftRail } from "./left-rail.svelte";

  let { children }: { children: Snippet } = $props();
  const rail = setLeftRail(() => page.url.pathname);
</script>

<Sidebar.Provider
  class="h-full min-h-0 overflow-hidden motion-reduce:[&_[data-slot=sidebar-container]]:transition-none motion-reduce:[&_[data-slot=sidebar-gap]]:transition-none"
  style={`--sidebar-width: ${rail.active ? "20rem" : "15rem"};`}
>
  {@render children()}
</Sidebar.Provider>
