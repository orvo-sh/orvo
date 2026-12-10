<script lang="ts">
  import * as Sidebar from "@repo/components/ui/sidebar";
  import { untrack, type Snippet } from "svelte";
  import { useLeftRail } from "./left-rail.svelte";

  let {
    active,
    openOnMobile = true,
    title,
    onclose,
    children,
    actions,
  }: {
    active: boolean;
    openOnMobile?: boolean;
    title: string;
    onclose: () => void;
    children: Snippet;
    actions?: Snippet;
  } = $props();
  const rail = useLeftRail();
  const sidebar = Sidebar.useSidebar();
  const owner = Symbol("left-rail-panel");

  $effect(() => {
    if (!active || !rail) return;
    const navigationOpen = untrack(() => sidebar.open);
    if (!sidebar.isMobile) untrack(() => sidebar.setOpen(true));
    rail.show({
      owner,
      content: children,
      actions,
      title: () => title,
      onclose: () => onclose(),
    });
    return () => {
      rail.clear(owner);
      sidebar.setOpen(navigationOpen);
    };
  });

  $effect(() => {
    if (sidebar.isMobile) sidebar.setOpenMobile(active && openOnMobile);
  });
</script>
