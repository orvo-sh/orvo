<script lang="ts">
  import { OrvoLogo } from '@repo/components/icons/orvo-logo';
  import { SlackIcon } from '@repo/components/icons/slack';
  import { IconHash } from '@tabler/icons-svelte';

  /** Laid out like the message Orvo sends. Keep the wording in step with `buildSlackMessage` in the app. */
  let {
    title,
    status,
    time,
    fields,
    resolved = false,
    channel = 'ops-alerts'
  }: {
    title: string;
    status: string;
    time: string;
    fields: [string, string][];
    resolved?: boolean;
    channel?: string;
  } = $props();
</script>

<figure
  aria-label="Example Orvo message in Slack"
  class="border-foreground/20 bg-background overflow-hidden rounded-xl border text-[0.95rem]"
>
  <div class="flex items-center justify-between border-b px-4 py-3">
    <span class="flex items-center gap-1 font-medium">
      <IconHash class="text-muted-foreground size-4" aria-hidden="true" />{channel}
    </span>
    <SlackIcon class="size-4.5" alt="Slack" />
  </div>
  <div class="flex gap-3 p-4">
    <span class="bg-muted grid size-9 shrink-0 place-items-center rounded-md">
      <OrvoLogo class="size-6" alt="" />
    </span>
    <div class="min-w-0 flex-1">
      <p class="flex items-baseline gap-2">
        <span class="font-semibold">Orvo</span>
        <span class="text-muted-foreground text-sm tabular-nums">{time}</span>
      </p>
      <p class="mt-1.5 flex items-center gap-2">
        <span
          class={['size-2.5 rounded-full', resolved ? 'bg-emerald-600' : 'bg-destructive']}
          aria-hidden="true"
        ></span>
        {status}
      </p>
      <p class="mt-0.5 font-semibold">{title}</p>
      <dl class="mt-3 space-y-0.5">
        {#each fields as [name, value] (name)}
          <div class="flex flex-wrap gap-x-1.5">
            <dt>{name}:</dt>
            <dd class="font-semibold">{value}</dd>
          </div>
        {/each}
      </dl>
      <div class="mt-4 flex flex-wrap gap-2 text-sm font-medium" aria-hidden="true">
        {#if !resolved}
          <span class="border-foreground/25 rounded-md border px-3 py-1.5">Ask Scout</span>
          <span class="rounded-md bg-emerald-800 px-3 py-1.5 text-white">Resolve</span>
        {/if}
        <span class="border-foreground/25 rounded-md border px-3 py-1.5">View in Orvo</span>
      </div>
    </div>
  </div>
</figure>
