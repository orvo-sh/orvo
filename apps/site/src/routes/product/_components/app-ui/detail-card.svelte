<script lang="ts">
  import * as Card from '@repo/components/ui/card';
  import { IconCopy, IconExternalLink } from '@tabler/icons-svelte';

  /** A group of fields from the app's side panel. Keep in step with `detail-card.svelte` there. */
  let {
    title,
    text,
    fields
  }: {
    title: string;
    text?: string;
    fields?: { label: string; value: string; href?: string }[];
  } = $props();
</script>

<section class="flex min-w-0 flex-col">
  <div class="text-secondary-foreground flex min-h-9 items-center justify-between px-2 text-sm">
    <h3 class="tracking-tight">{title}</h3>
    {#if text}<IconCopy class="size-3.5 opacity-75" aria-hidden="true" />{/if}
  </div>
  <Card.Root class="w-full min-w-0 gap-0 p-0 shadow-xs">
    {#if text}
      <p class="px-4 py-2.5 font-mono text-sm break-words">{text}</p>
    {:else}
      <dl class="divide-y">
        {#each fields ?? [] as field (field.label)}
          <div class="flex min-w-0 items-start gap-3 px-4 py-2.5 text-sm">
            <dt class="text-muted-foreground w-24 shrink-0 truncate" title={field.label}>
              {field.label}
            </dt>
            <dd class="min-w-0 flex-1 font-mono break-words tabular-nums">
              {#if field.href}
                <!-- eslint-disable svelte/no-navigation-without-resolve -->
                <a
                  href={field.href}
                  class="text-secondary-foreground hover:text-foreground inline-flex items-center gap-1 font-medium underline underline-offset-4"
                  >{field.value}<IconExternalLink class="size-3.5 shrink-0" aria-hidden="true" /></a
                >
                <!-- eslint-enable svelte/no-navigation-without-resolve -->
              {:else}{field.value}{/if}
            </dd>
          </div>
        {/each}
      </dl>
    {/if}
  </Card.Root>
</section>
