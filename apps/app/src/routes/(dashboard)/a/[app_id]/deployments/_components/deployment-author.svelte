<script lang="ts">
  import * as Avatar from "@repo/components/ui/avatar";

  let {
    author,
    avatarUrl = null,
    size = "sm",
    avatarOnly = false,
  }: {
    author: string | null | undefined;
    avatarUrl?: string | null;
    size?: "xs" | "sm" | "md" | "lg";
    avatarOnly?: boolean;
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
    size === "lg"
      ? "size-9 text-sm"
      : size === "xs"
        ? "size-4 text-[9px]"
        : size === "md"
          ? "size-8 text-xs"
          : "size-5 text-[10px]",
  );
</script>

{#snippet avatar()}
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
{/snippet}

{#if avatarOnly}
  <span class="inline-flex" role="img" aria-label={displayName}>
    {@render avatar()}
  </span>
{:else}
  <span class="inline-flex min-w-0 items-center gap-1.5">
    {@render avatar()}
    <span class="truncate">{displayName}</span>
  </span>
{/if}
