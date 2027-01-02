<script lang="ts">
  import {
    Avatar,
    AvatarFallback,
    AvatarImage,
  } from "@repo/components/ui/avatar";

  let {
    apps,
    currentAppId,
  }: {
    apps: {
      id: string;
      name: string;
      logo: string | null;
    }[];
    currentAppId?: string;
  } = $props();

  const activeApp = $derived(
    apps.find((app) => app.id === currentAppId) ?? apps[0],
  );
</script>

<div class="inline-flex max-w-full items-center gap-2 px-2 py-1 text-sm font-medium">
  {#if activeApp}
    <Avatar size="xs" class="after:rounded-xs">
      <AvatarImage
        src={activeApp.logo ?? undefined}
        alt={activeApp.name}
        class="rounded-xs object-cover"
      />
      <AvatarFallback
        id={activeApp.id}
        name={activeApp.name}
        class="rounded-xs text-[0.7rem]"
      />
    </Avatar>
    <span class="truncate text-foreground">{activeApp.name}</span>
  {/if}
</div>
