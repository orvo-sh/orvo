<script lang="ts">
  import { cn } from "@repo/components";
  import {
    IconDatabase,
    IconExternalLink,
    IconServer,
    IconStack2,
  } from "@tabler/icons-svelte";
  import TechnologyIcon from "$lib/telemetry/technology-icon.svelte";
  import type { ServiceNode } from "../types";

  let { service, class: className }: { service: ServiceNode; class?: string } =
    $props();
</script>

{#if service.technology}
  <TechnologyIcon technology={service.technology} class={className} />
{:else}
  {@const Icon =
    service.kind === "database"
      ? IconDatabase
      : service.kind === "messaging"
        ? IconStack2
        : service.kind === "external"
          ? IconExternalLink
          : IconServer}
  <Icon
    class={cn("size-4 shrink-0 text-muted-foreground", className)}
    aria-hidden="true"
  />
{/if}
