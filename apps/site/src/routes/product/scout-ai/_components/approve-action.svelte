<script lang="ts">
  import { Button } from '@repo/components/ui/button';
  import { Card } from '@repo/components/ui/card';
  import { IconAlertCircle, IconPlus } from '@tabler/icons-svelte';
  import ScoutExchange from '../../_components/scout-exchange.svelte';

  let choice = $state<'approved' | 'denied' | null>(null);
</script>

<Card class="border-foreground/20 relative gap-0 border p-5 shadow-none ring-0 sm:p-6">
  <ScoutExchange question="Warn us before the pool fills up next time.">
    <p>
      The pool holds 20 connections. I’ll alert <strong class="font-medium">#ops-alerts</strong> when
      it averages more than 16 for 5 minutes, which leaves you time to react.
    </p>
    <!-- The approval card from the app's chat. -->
    <div class="bg-card mt-3 rounded-xl border p-3">
      <p class="flex items-center gap-2 font-medium">
        <IconPlus class="text-muted-foreground size-4" aria-hidden="true" />Approve this action?
      </p>
      <p class="text-muted-foreground mt-1">
        Create an alert rule for when the payments connection pool is filling up.
      </p>
      <div class="mt-3 flex min-h-8 items-center justify-end gap-2" aria-live="polite">
        {#if choice}
          <p class="text-muted-foreground mr-auto flex items-center gap-2">
            {#if choice === 'approved'}
              <IconPlus class="size-3.5" aria-hidden="true" />Created alert rule
            {:else}
              <IconAlertCircle class="size-3.5" aria-hidden="true" />Action denied
            {/if}
          </p>
          <Button variant="ghost" size="sm" onclick={() => (choice = null)}>Undo</Button>
        {:else}
          <Button variant="outline" size="sm" onclick={() => (choice = 'denied')}>Deny</Button>
          <Button size="sm" onclick={() => (choice = 'approved')}>Approve</Button>
        {/if}
      </div>
    </div>
  </ScoutExchange>
</Card>
