<script lang="ts">
  import { OrvoLogo } from '@repo/components/icons/orvo-logo';
  import { SlackIcon } from '@repo/components/icons/slack';
  import { Avatar, AvatarFallback } from '@repo/components/ui/avatar';
  import { IconHash } from '@tabler/icons-svelte';
</script>

<div class="flex items-center justify-between gap-3">
  <span class="flex items-center gap-1.5 text-sm font-medium">
    <IconHash class="text-muted-foreground size-4" aria-hidden="true" />
    engineering
  </span>
  <SlackIcon class="size-4.5" alt="Slack" />
</div>
<div class="mt-4 space-y-4 text-sm leading-relaxed">
  <div class="flex gap-2.5">
    <Avatar class="size-8 shrink-0 rounded-lg">
      <AvatarFallback id="user_demo" class="rounded-lg text-xs font-medium">DF</AvatarFallback>
    </Avatar>
    <div class="min-w-0 leading-snug">
      <p class="font-medium">Decie</p>
      <p class="mt-0.5">
        <span class="text-primary bg-primary/10 rounded px-1">@Orvo</span> is anything else affected?
      </p>
    </div>
  </div>
  <div class="flex gap-2.5">
    <div class="bg-muted grid size-8 shrink-0 place-items-center rounded-lg">
      <OrvoLogo class="size-5" alt="" />
    </div>
    <div class="min-w-0 leading-snug">
      <p class="font-medium">Orvo</p>
      <p class="mt-0.5 leading-relaxed">
        No, only <strong class="font-medium">payments</strong>. Catalogue and inventory look normal.
        Check the payments database connections next.
      </p>
    </div>
  </div>
  <div class="flex gap-2.5">
    <Avatar class="size-8 shrink-0 rounded-lg">
      <AvatarFallback id="user_demo" class="rounded-lg text-xs font-medium">DF</AvatarFallback>
    </Avatar>
    <div class="min-w-0 leading-snug">
      <p class="font-medium">Decie</p>
      <p class="mt-0.5">Thanks, rolling back to v2.8.0 now.</p>
    </div>
  </div>
</div>
