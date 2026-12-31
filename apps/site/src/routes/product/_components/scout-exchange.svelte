<script lang="ts">
  import { OrvoLogo } from '@repo/components/icons/orvo-logo';
  import { IconCornerDownRight } from '@tabler/icons-svelte';
  import type { Snippet } from 'svelte';

  /** A question and Scout's reply. `about` is the record the question was asked from. */
  let { question, about, children }: { question: string; about?: string; children: Snippet } =
    $props();
</script>

<div class="space-y-4 text-base leading-relaxed">
  <div class="flex flex-col items-end gap-1.5">
    {#if about}
      <p class="flex max-w-full items-center gap-1.5 font-mono text-[0.8rem]">
        <IconCornerDownRight class="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
        <span
          class="border-foreground/20 bg-background min-w-0 truncate rounded-lg border px-2.5 py-1"
          >{about}</span
        >
      </p>
    {/if}
    <p class="bg-muted rounded-xl rounded-br-sm px-4 py-2">{question}</p>
  </div>
  <div class="flex items-start gap-3">
    <span class="bg-muted grid size-9 shrink-0 place-items-center rounded-lg">
      <OrvoLogo class="size-6" alt="" />
    </span>
    <div class="min-w-0 flex-1 pt-1">{@render children()}</div>
  </div>
</div>
