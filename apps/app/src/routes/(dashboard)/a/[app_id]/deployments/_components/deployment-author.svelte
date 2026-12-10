<script lang="ts">
  import * as Avatar from "@repo/components/ui/avatar";

  let {
    author,
    avatarUrl = null,
    size = "sm",
  }: {
    author: string | null | undefined;
    avatarUrl?: string | null;
    size?: "xs" | "sm";
  } = $props();

  const displayName = $derived(author?.trim() || "Unknown");
  const initials = $derived(
    displayName
      .split(/[\s@._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "?",
  );
  const avatarClass = $derived(
    size === "xs" ? "size-4 text-[9px]" : "size-5 text-[10px]",
  );
</script>

<span class="inline-flex min-w-0 items-center gap-1.5">
  <Avatar.Root class={`${avatarClass} shrink-0 border border-border/60`}>
    {#if avatarUrl}
      <Avatar.Image
        src={avatarUrl}
        alt={displayName}
        referrerpolicy="no-referrer"
        loading="lazy"
      />
    {/if}
    <Avatar.Fallback class="bg-muted font-medium text-muted-foreground">
      {initials}
    </Avatar.Fallback>
  </Avatar.Root>
  <span class="truncate">{displayName}</span>
</span>
