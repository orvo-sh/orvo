<script lang="ts">
  import { OrvoLogo } from '@repo/components/icons/orvo-logo';

  /** One of Orvo's messages. Keep the wording in step with `buildSlackMessage` in the app. */
  let {
    title,
    status,
    time,
    fields,
    resolved = false
  }: {
    title: string;
    status: string;
    time: string;
    fields: [string, string][];
    resolved?: boolean;
  } = $props();
</script>

<div class="flex gap-2.5 text-sm">
  <span class="bg-muted grid size-9 shrink-0 place-items-center rounded-md">
    <OrvoLogo class="size-6" alt="" />
  </span>
  <div class="min-w-0 flex-1">
    <p class="flex items-center gap-1.5 leading-none">
      <span class="font-semibold">Orvo</span>
      <span
        class="bg-muted text-muted-foreground rounded-sm px-1 py-0.5 text-[0.625rem] leading-none"
        >APP</span
      >
      <span class="text-muted-foreground text-xs tabular-nums">{time}</span>
    </p>
    <p class="mt-2 flex items-center gap-2">
      <span
        class={['size-2.5 rounded-full', resolved ? 'bg-emerald-600' : 'bg-destructive']}
        aria-hidden="true"
      ></span>
      {status}
    </p>
    <p class="font-semibold">{title}</p>
    <dl class="mt-2 space-y-0.5">
      {#each fields as [name, value] (name)}
        <div class="flex flex-wrap gap-x-1.5">
          <dt>{name}:</dt>
          <dd class="font-semibold">{value}</dd>
        </div>
      {/each}
    </dl>
    <p class="mt-3 flex flex-wrap gap-2 font-medium" aria-hidden="true">
      {#if !resolved}
        <span class="bg-card rounded-md border px-3 py-1.5">Ask Scout</span>
        <span class="rounded-md bg-emerald-800 px-3 py-1.5 text-white">Resolve</span>
      {/if}
      <span class="bg-card rounded-md border px-3 py-1.5">View in Orvo</span>
    </p>
  </div>
</div>
