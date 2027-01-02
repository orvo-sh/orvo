<script lang="ts">
  import { cn } from '@repo/components';
  import { SlackIcon } from '@repo/components/icons/slack';
  import {
    IconBellFilled,
    IconHash,
    IconMessageCircleFilled,
    IconSearch
  } from '@tabler/icons-svelte';
  import type { Snippet } from 'svelte';

  /** The Slack window from the homepage's alerts card, with room for a real message. */
  let {
    channel,
    label,
    class: className,
    children
  }: { channel: string; label: string; class?: string; children: Snippet } = $props();
</script>

<figure
  aria-label={label}
  class={cn('border-border bg-card flex flex-col overflow-hidden rounded-xl border', className)}
>
  <div class="bg-muted/70 flex items-center gap-4 border-b px-3 py-2">
    <span class="flex shrink-0 items-center gap-1.5" aria-hidden="true">
      <span class="size-2.5 rounded-full border border-black/10 bg-[#ff5f57]"></span>
      <span class="size-2.5 rounded-full border border-black/10 bg-[#febc2e]"></span>
      <span class="size-2.5 rounded-full border border-black/10 bg-[#28c840]"></span>
    </span>
    <span
      class="text-muted-foreground bg-background flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1 text-xs"
      aria-hidden="true"
    >
      <IconSearch class="size-3.5 shrink-0" /> Search in Slack
    </span>
  </div>
  <div class="flex flex-1">
    <div
      class="hidden w-13 shrink-0 flex-col items-center gap-2 border-r bg-[#611f69] px-2 py-3 text-white/75 sm:flex"
      aria-hidden="true"
    >
      <span class="mb-1 grid size-8 place-items-center rounded-lg bg-white">
        <SlackIcon class="size-4.5" alt="" />
      </span>
      <span class="grid size-8 place-items-center rounded-lg bg-white/20 text-white">
        <IconMessageCircleFilled class="size-4" />
      </span>
      <span class="grid size-8 place-items-center"><IconBellFilled class="size-4" /></span>
    </div>
    <div class="min-w-0 flex-1">
      <p class="flex items-center gap-1 border-b px-4 py-2.5 text-sm font-semibold">
        <IconHash class="text-muted-foreground size-4" aria-hidden="true" />{channel}
      </p>
      <div class="flex items-center gap-2 px-4 pt-3 text-xs font-medium text-[#611f69]">
        <span class="h-px flex-1 bg-current/20" aria-hidden="true"></span>
        Today
        <span class="h-px flex-1 bg-current/20" aria-hidden="true"></span>
      </div>
      <div class="space-y-5 px-4 py-4">{@render children()}</div>
    </div>
  </div>
</figure>
