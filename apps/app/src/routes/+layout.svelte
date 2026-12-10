<script lang="ts">
  import { untrack } from "svelte";
  import { provideDeploymentMarkers } from "$lib/preferences/deployment-markers";
  import { browser } from "$app/environment";
  import { initAppAnalytics } from "$lib/app-analytics";
  import { Toaster } from "@repo/components/ui/sonner";
  import * as Tooltip from "@repo/components/ui/tooltip";
  import { ModeWatcher } from "mode-watcher";

  import "../app.css";
  import type { LayoutData } from "./$types";

  let {
    children,
    data,
  }: {
    children: import("svelte").Snippet;
    data: LayoutData;
  } = $props();

  provideDeploymentMarkers(untrack(() => data.showDeploymentMarkers));

  if (browser) initAppAnalytics();
</script>

<ModeWatcher
  defaultMode={data.themeMode}
  track={false}
  disableHeadScriptInjection
/>
<Toaster />
<Tooltip.Provider>
  {@render children()}
</Tooltip.Provider>
