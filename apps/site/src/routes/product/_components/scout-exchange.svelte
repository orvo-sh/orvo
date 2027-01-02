<script lang="ts">
  import { OrvoLogo } from '@repo/components/icons/orvo-logo';
  import { Avatar, AvatarFallback } from '@repo/components/ui/avatar';
  import { IconCircleFilled, IconCornerDownRight } from '@tabler/icons-svelte';
  import type { Snippet } from 'svelte';

  /** A question and Scout's reply, drawn like the homepage's. `about` is the record it was asked from. */
  let { question, about, children }: { question: string; about?: string; children: Snippet } =
    $props();
</script>

<div class="space-y-4 text-sm leading-relaxed">
  <div class="flex items-end justify-end gap-2.5">
    <div class="flex min-w-0 flex-col items-end gap-1.5">
      {#if about}
        <div class="flex max-w-full items-center gap-1.5">
          <IconCornerDownRight class="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
          <div
            class="bg-background flex min-w-0 items-center gap-2 rounded-lg border px-2.5 py-1 font-mono text-[0.8rem]"
          >
            <IconCircleFilled class="text-destructive size-2 shrink-0" aria-hidden="true" />
            <span class="min-w-0 truncate">{about}</span>
          </div>
        </div>
      {/if}
      <p class="bg-muted rounded-xl rounded-br-sm px-3.5 py-1.5">{question}</p>
    </div>
    <Avatar class="size-8 shrink-0 rounded-lg" aria-hidden="true">
      <AvatarFallback id="user_demo" class="rounded-lg text-xs font-medium">DF</AvatarFallback>
    </Avatar>
  </div>
  <div class="flex items-start gap-2.5">
    <span class="bg-muted grid size-8 shrink-0 place-items-center rounded-lg">
      <OrvoLogo class="size-5" alt="" />
    </span>
    <div class="min-w-0 flex-1 pt-1">{@render children()}</div>
  </div>
</div>
