<script lang="ts">
  import { OrvoLogo } from '@repo/components/icons/orvo-logo';
  import { SlackIcon } from '@repo/components/icons/slack';
  import {
    IconArrowRight,
    IconBellFilled,
    IconHash,
    IconMailFilled,
    IconMessageCircleFilled,
    IconSearch,
    IconWebhook
  } from '@tabler/icons-svelte';
  import { Card } from '@repo/components/ui/card';
</script>

<Card
  class="border-foreground/20 relative flex-1 gap-0 overflow-hidden p-0 shadow-none border ring-0"
  data-testid="alerts-feature"
>
  <div class="relative p-5">
    <h2 class="text-secondary-foreground text-lg font-medium">Alerts &amp; notifications</h2>
    <p class="text-muted-foreground mt-1.5 text-base leading-relaxed">
      Get notified when your telemetry crosses a threshold, through
      <a
        href="/docs/integrations/slack"
        class="text-foreground inline-flex items-center gap-1 align-baseline underline underline-offset-4"
        ><SlackIcon class="size-3.5 self-center" alt="" />Slack</a
      >,
      <a
        href="/docs/integrations/email"
        class="text-foreground inline-flex items-center gap-1 align-baseline underline underline-offset-4"
        ><IconMailFilled class="size-3.5 self-center" aria-hidden="true" />email</a
      >, or
      <a
        href="/docs/integrations/webhooks"
        class="text-foreground inline-flex items-center gap-1 align-baseline underline underline-offset-4"
        ><IconWebhook class="size-3.5 self-center" stroke={2.5} aria-hidden="true" />webhooks</a
      >.
      <a
        href="/docs/product/alerts"
        class="text-foreground inline-flex items-center text-base underline underline-offset-4"
      >
        Explore alerts <IconArrowRight class="ml-1 size-4" aria-hidden="true" />
      </a>
    </p>
  </div>

  <figure
    aria-label="Example Orvo incident notification in Slack"
    class="mt-2 ml-3 flex flex-1 flex-col sm:ml-5"
  >
    <div class="slack-window border-border bg-card flex flex-1 flex-col overflow-hidden rounded-tl-xl border border-r-0 border-b-0">
      <div class="border-border bg-muted/70 flex items-center gap-3 border-b px-3 py-2 sm:gap-4">
        <span class="flex shrink-0 items-center gap-1.5" aria-hidden="true">
          <span class="size-2.5 rounded-full border border-black/10 bg-[#ff5f57]"></span>
          <span class="size-2.5 rounded-full border border-black/10 bg-[#febc2e]"></span>
          <span class="size-2.5 rounded-full border border-black/10 bg-[#28c840]"></span>
        </span>
        <span class="text-muted-foreground bg-background flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1 text-xs">
          <IconSearch class="size-3.5 shrink-0" aria-hidden="true" />
          <span class="truncate">Search in Slack</span>
        </span>
      </div>

      <div class="flex flex-1">
        <div
          class="border-border bg-muted/40 hidden w-12 shrink-0 flex-col items-center gap-2 border-r px-2 py-3 sm:flex"
          aria-hidden="true"
        >
          <span class="mb-1 grid size-8 place-items-center">
            <SlackIcon class="size-5" alt="" />
          </span>
          <span class="grid size-8 place-items-center rounded-lg bg-[#611f69]/10 text-[#611f69]">
            <IconMessageCircleFilled class="size-4" />
          </span>
          <span class="text-muted-foreground grid size-8 place-items-center">
            <IconBellFilled class="size-4" />
          </span>
        </div>

        <div class="@container min-w-0 flex-1">
          <div class="border-border flex items-center justify-between gap-2 border-b px-3 py-2.5">
            <p class="slack-channel text-foreground relative flex min-w-0 items-center text-sm font-semibold">
              <IconHash class="slack-channel-icon text-muted-foreground absolute start-[calc(0.5rem_+_2px_-_var(--sender-inset))] size-4" aria-hidden="true" />
              <span class="truncate">production-alerts</span>
            </p>
            <SlackIcon class="size-4 shrink-0 sm:hidden" alt="Slack" />
          </div>

          <div class="flex items-center gap-2 px-3 pt-3 text-xs font-medium text-[#611f69]">
            <span class="h-px flex-1 bg-current/20" aria-hidden="true"></span>
            Today
            <span class="h-px flex-1 bg-current/20" aria-hidden="true"></span>
          </div>

          <div class="px-3 py-3">
            <div class="slack-message relative min-w-0 space-y-2.5 text-sm">
              <p class="text-foreground flex flex-wrap items-center gap-2 font-semibold">
                <span class="slack-avatar bg-muted grid size-8 shrink-0 place-items-center rounded-md">
                  <OrvoLogo class="size-6" alt="" />
                </span>
                Orvo
                <span class="bg-muted text-muted-foreground rounded px-1 py-0.5 text-[10px] font-medium">AGENT</span>
                <span class="text-muted-foreground text-xs font-normal">10:42</span>
              </p>
              <div class="space-y-1.5 text-sm leading-snug">
                <p class="text-foreground font-semibold tracking-tight">Incident opened - High CPU Usage</p>
                <p class="text-muted-foreground">Container CPU on prod-worker-01</p>
                <dl class="flex flex-wrap gap-x-4 gap-y-1">
                  <div class="flex items-baseline gap-1.5">
                    <dt class="text-muted-foreground">Observed</dt>
                    <dd class="text-foreground font-mono font-medium">91%</dd>
                  </div>
                  <div class="flex items-baseline gap-1.5">
                    <dt class="text-muted-foreground">Threshold</dt>
                    <dd class="text-foreground font-mono font-medium">&gt; 80%</dd>
                  </div>
                </dl>
              </div>

              <div class="flex flex-col gap-1.5 pt-3 text-center text-sm font-medium">
                <span class="grid min-h-[30px] place-items-center rounded-md bg-emerald-800 px-2.5 text-white">Resolve</span>
                <span class="border-border bg-card grid min-h-[30px] place-items-center rounded-md border px-2">View in Orvo</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </figure>
</Card>

<style>
  .slack-window {
    mask-image: radial-gradient(
      ellipse 110% 120% at top left,
      black 48%,
      rgb(0 0 0 / 95%) 64%,
      rgb(0 0 0 / 84%) 80%,
      rgb(0 0 0 / 65%) 98%,
      rgb(0 0 0 / 38%) 125%
    );
  }

  .slack-channel,
  .slack-message {
    --sender-inset: 2.25rem;
  }

  .slack-message {
    padding-inline-start: var(--sender-inset);
  }

  .slack-channel {
    margin-inline-start: var(--sender-inset);
  }

  .slack-avatar {
    position: absolute;
    inset-inline-start: 0;
    top: 0;
  }

  @container (width >= 17.5rem) {
    .slack-channel,
    .slack-message {
      --sender-inset: 2.5rem;
    }
  }
</style>
