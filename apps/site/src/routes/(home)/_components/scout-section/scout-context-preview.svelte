<script lang="ts">
  import { OrvoLogo } from '@repo/components/icons/orvo-logo';
  import { Avatar, AvatarFallback } from '@repo/components/ui/avatar';
  import { IconCircleFilled, IconCornerDownRight } from '@tabler/icons-svelte';
</script>

<div class="space-y-4 pt-2 text-sm leading-relaxed select-none" aria-hidden="true">
  <div class="flex items-end justify-end gap-2.5">
    <div class="flex min-w-0 max-w-[90%] flex-col items-end gap-1.5">
      <div class="flex max-w-full items-center gap-1.5">
        <IconCornerDownRight class="text-muted-foreground size-3.5 shrink-0" />
        <div
          class="bg-background border-border flex min-w-0 items-center gap-2 rounded-lg border px-2.5 py-1.5 font-mono text-xs"
        >
          <span
            class="text-destructive bg-destructive/10 inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 uppercase"
          >
            <IconCircleFilled class="size-2" />
            error
          </span>
          <span class="text-muted-foreground shrink-0 tabular-nums">10:32:14</span>
          <span class="text-foreground min-w-0 truncate">connection pool exhausted</span>
        </div>
      </div>

      <div class="bg-muted text-foreground rounded-xl rounded-br-sm px-3.5 py-2">
        Why is this spiking right now?
      </div>
    </div>

    <Avatar class="size-8 shrink-0 rounded-lg">
      <AvatarFallback id="user_demo" class="rounded-lg text-xs font-medium">DF</AvatarFallback>
    </Avatar>
  </div>

  <div class="flex items-start gap-2.5">
    <div class="bg-muted flex size-8 shrink-0 items-center justify-center rounded-lg">
      <OrvoLogo class="size-5" alt="" />
    </div>
    <p class="text-foreground min-w-0">
      Retries in <strong class="font-medium">payments v2.8.1</strong> are holding all 100 Postgres
      connections open after timeouts. Checkout traces spend
      <strong class="font-medium">4.7s</strong> waiting on the pool before failing.
    </p>
  </div>
</div>
