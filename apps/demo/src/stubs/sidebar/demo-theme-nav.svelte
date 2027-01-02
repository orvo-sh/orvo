<script lang="ts">
  import { setThemeMode } from "$lib/theme/theme";
  import * as Sidebar from "@repo/components/ui/sidebar";
  import { IconMoon, IconSunHigh } from "@tabler/icons-svelte";
  import { mode, setMode } from "mode-watcher";

  const isDarkMode = $derived(mode.current === "dark");

  const toggleTheme = () => {
    const next = isDarkMode ? "light" : "dark";
    setMode(next);
    setThemeMode(next);
  };
</script>

<Sidebar.MenuItem>
  <Sidebar.MenuButton
    class="gap-2.5"
    tooltipContent={isDarkMode ? "Light mode" : "Dark mode"}
    onclick={toggleTheme}
  >
    {#if isDarkMode}
      <IconSunHigh class="opacity-75" />
      <span>Light mode</span>
    {:else}
      <IconMoon class="opacity-75" />
      <span>Dark mode</span>
    {/if}
  </Sidebar.MenuButton>
</Sidebar.MenuItem>
