<script lang="ts">
  import { track } from '@repo/analytics';
  import { Button } from '@repo/components/ui/button';
  import { SIGN_UP_URL } from '../../sign-up';
</script>

<div class="p-2 pb-1">
  <Button
    size="sm"
    class="w-full"
    href={SIGN_UP_URL}
    target="_blank"
    rel="noopener"
    onclick={() => track('signup_clicked', { placement: 'demo_sidebar' })}
  >
    Start free trial
  </Button>
</div>
