<script lang="ts">
  import { SlackIcon } from '@repo/components/icons/slack';
  import { IconArrowRight, IconMailFilled, IconWebhook } from '@tabler/icons-svelte';
  import { Card } from '@repo/components/ui/card';
</script>

<Card
  class="relative h-fit gap-0 self-start overflow-hidden p-0 shadow-none"
  data-testid="alerts-feature"
>
  <div class="relative p-5">
    <h2 class="text-secondary-foreground text-lg font-medium">Alerts &amp; notifications</h2>
    <p class="text-muted-foreground mt-1.5 text-base leading-relaxed">
      Get notified when your telemetry crosses a threshold, through
      <a
        href="/docs/integrations/slack"
        class="text-primary inline-flex items-center gap-1 align-baseline underline-offset-4 hover:underline"
        ><SlackIcon class="size-3.5 self-center" alt="" />Slack</a
      >,
      <a
        href="/docs/integrations/email"
        class="text-primary inline-flex items-center gap-1 align-baseline underline-offset-4 hover:underline"
        ><IconMailFilled class="size-3.5 self-center" aria-hidden="true" />email</a
      >, or
      <a
        href="/docs/integrations/webhooks"
        class="text-primary inline-flex items-center gap-1 align-baseline underline-offset-4 hover:underline"
        ><IconWebhook class="size-3.5 self-center" stroke={2.5} aria-hidden="true" />webhooks</a
      >.
      <a
        href="/docs/product/alerts"
        class="text-foreground bg-highlight/30 hover:bg-highlight/50 inline-flex rounded-md px-2 text-base underline-offset-4 transition-colors"
      >
        Explore alerts <IconArrowRight class="mt-1 ml-1 size-4" aria-hidden="true" />
      </a>
    </p>
  </div>
</Card>
