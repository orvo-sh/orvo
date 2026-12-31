<script lang="ts">
  import { Button } from '@repo/components/ui/button';
  import { IconCheck, IconPlus, IconRotate, IconX } from '@tabler/icons-svelte';
  import ScoutExchange from '../../_components/scout-exchange.svelte';

  const rule = [
    ['Metric', 'db.client.connection.usage'],
    ['When', 'Average above 16'],
    ['Over', '5 minutes'],
    ['Tell', '#ops-alerts']
  ] as const;
  let choice = $state<'approved' | 'denied' | null>(null);
</script>

<div class="border-foreground/20 bg-background rounded-xl border p-4 sm:p-6">
  <ScoutExchange question="Warn us before the pool fills up next time.">
    <p>The pool holds 20 connections, so I’d warn you at 16.</p>
    <div class="border-foreground/20 mt-3 rounded-xl border p-4">
      <p class="flex items-center gap-2 font-medium">
        <IconPlus class="text-muted-foreground size-4" aria-hidden="true" />Approve this action?
      </p>
      <p class="mt-1">Create the alert rule “Payments pool filling up”.</p>
      <dl class="mt-3 divide-y border-y text-sm">
        {#each rule as [name, value] (name)}
          <div class="flex gap-3 py-2 sm:gap-4">
            <dt class="text-muted-foreground w-12 shrink-0 sm:w-16">{name}</dt>
            <dd
              class="min-w-0 break-words {name === 'Metric'
                ? 'font-mono text-xs leading-5 sm:text-[0.8rem]'
                : ''}"
            >
              {value}
            </dd>
          </div>
        {/each}
      </dl>
      <div class="mt-4 flex min-h-10 flex-wrap items-center justify-end gap-2" aria-live="polite">
        {#if choice}
          <p class="mr-auto flex items-center gap-2">
            {#if choice === 'approved'}
              <IconCheck class="size-5 text-emerald-700" aria-hidden="true" />Rule created.
            {:else}
              <IconX class="size-5" aria-hidden="true" />Nothing was changed.
            {/if}
          </p>
          <Button variant="ghost" size="lg" onclick={() => (choice = null)}>
            <IconRotate data-slot="button-icon" />Try again
          </Button>
        {:else}
          <Button variant="outline" size="lg" onclick={() => (choice = 'denied')}>Deny</Button>
          <Button size="lg" onclick={() => (choice = 'approved')}>Approve</Button>
        {/if}
      </div>
    </div>
  </ScoutExchange>
</div>
