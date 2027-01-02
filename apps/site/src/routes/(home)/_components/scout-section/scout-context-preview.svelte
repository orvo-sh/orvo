<script lang="ts">
  import { OrvoLogo } from '@repo/components/icons/orvo-logo';
  import { Avatar, AvatarFallback } from '@repo/components/ui/avatar';
  import { IconCircleFilled, IconCornerDownRight } from '@tabler/icons-svelte';
</script>

<div class="space-y-4 text-sm leading-relaxed select-none" aria-hidden="true">
  <div class="flex items-end justify-end gap-2.5">
    <div class="flex min-w-0 flex-col items-end gap-1.5">
      <div class="flex max-w-full items-center gap-1.5">
        <IconCornerDownRight class="text-muted-foreground size-3.5 shrink-0" />
        <div
          class="bg-background border-border flex min-w-0 items-center gap-2 rounded-lg border px-2.5 py-1 font-mono text-[0.8rem]"
        >
          <IconCircleFilled class="text-destructive size-2 shrink-0" />
          <span class="min-w-0 truncate">connection pool exhausted</span>
        </div>
      </div>
      <div class="bg-muted rounded-xl rounded-br-sm px-3.5 py-1.5">Why is this spiking?</div>
    </div>
    <Avatar class="size-8 shrink-0 rounded-lg">
      <AvatarFallback id="user_demo" class="rounded-lg text-xs font-medium">DF</AvatarFallback>
    </Avatar>
  </div>

  <div class="flex items-start gap-2.5">
    <div class="bg-muted grid size-8 shrink-0 place-items-center rounded-lg">
      <OrvoLogo class="size-5" alt="" />
    </div>
    <p class="min-w-0 pt-1">
      Retries in <strong class="font-medium">payments v2.8.1</strong> are holding all 100 Postgres
      connections open. Checkout spends <strong class="font-medium">4.7s</strong> waiting, then fails.
      Roll back to v2.8.0 first.
    </p>
  </div>
</div>
