<script lang="ts">
  import { untrack } from "svelte";
  import { provideDeploymentMarkers } from "$lib/preferences/deployment-markers";
  import { env } from "$env/dynamic/public";
  import { browser } from "$app/environment";
  import { init } from "@repo/analytics";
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

  if (browser && env.PUBLIC_POSTHOG_ENABLED === "true") {
    init({
      projectToken: env.PUBLIC_POSTHOG_PROJECT_TOKEN,
      host: env.PUBLIC_POSTHOG_HOST,
      uiHost: env.PUBLIC_POSTHOG_UI_HOST,
    });
  }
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
