<script lang="ts">
  import { Button } from '@repo/components/ui/button';
  import { SIGN_UP_URL } from '../../sign-up';
  import { tour } from '../../tour/state.svelte';
</script>

<div class="flex flex-col gap-1 p-2 pb-1">
  <Button size="sm" class="w-full" href={SIGN_UP_URL} target="_blank" rel="noopener">
    Start free trial
  </Button>
  {#if tour.status === 'off'}
    <Button variant="ghost" size="sm" class="text-muted-foreground w-full" onclick={tour.start}>
      Take the tour
    </Button>
  {/if}
</div>
