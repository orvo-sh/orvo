<script lang="ts">
  import { Button } from "@repo/components/ui/button";
  import * as Sidebar from "@repo/components/ui/sidebar";
  import { IconArrowLeft, IconX } from "@tabler/icons-svelte";
  import { useLeftRail } from "./left-rail.svelte";

  const rail = useLeftRail();
  const sidebar = Sidebar.useSidebar();
</script>

{#if rail?.active}
  {@const panel = rail.active}
  <aside
    class="rail-content absolute inset-0 flex min-h-0 flex-col bg-sidebar"
    aria-label={panel.title()}
    data-testid="left-rail"
  >
    <header class="flex h-14 shrink-0 items-center gap-2 border-b px-3">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Back to navigation"
        onclick={() => panel.onclose()}
      >
        <IconArrowLeft data-slot="button-icon" />
      </Button>
      <h2 class="min-w-0 flex-1 truncate text-sm font-medium">
        {panel.title()}
      </h2>
      {@render panel.actions?.()}
      <Button
        class="md:hidden"
        variant="ghost"
        size="icon-sm"
        aria-label="Close editor"
        onclick={() => sidebar.setOpenMobile(false)}
      >
        <IconX data-slot="button-icon" />
      </Button>
    </header>
    <div class="flex min-h-0 flex-1 flex-col" data-testid="page-editor-sidebar">
      {@render panel.content()}
    </div>
  </aside>
{/if}

<style>
  .rail-content {
    animation: enter 160ms ease-out;
  }
  @keyframes enter {
    from {
      opacity: 0;
      transform: translateX(-6px);
    }
    to {
      opacity: 1;
      transform: translateX(0);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .rail-content {
      animation: none;
    }
  }
</style>
