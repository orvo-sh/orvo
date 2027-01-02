<script lang="ts">
  import ChatToolPart from '@app/lib/chat/chat-tool-part.svelte';
  import { useChatState } from '@app/lib/chat/chat-state.svelte';
  import { track } from '@repo/analytics';
  import { Button } from '@repo/components/ui/button';
  import { IconAsterisk } from '@tabler/icons-svelte';
  import type { ComponentProps } from 'svelte';
  import { SIGN_UP_URL, TRIAL_TERMS } from '../sign-up';
  import { getDemoQuestions } from './answers';
  import { SIGN_UP_TOOL } from './conversations';

  let props: ComponentProps<typeof ChatToolPart> = $props();

  const chat = useChatState();
  const questions = getDemoQuestions();
  const busy = $derived(
    ['submitted', 'streaming'].includes(chat.activeSession?.client.status ?? '')
  );
</script>

{#if props.part.toolName === SIGN_UP_TOOL}
  <div class="mt-4 flex flex-col gap-5" data-testid="scout-sign-up">
    <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
      <Button
        size="sm"
        href={SIGN_UP_URL}
        target="_blank"
        rel="noopener"
        onclick={() => track('signup_clicked', { placement: 'demo_scout' })}
        >Start free trial</Button
      >
      <span class="text-muted-foreground flex items-center gap-x-0.5 text-sm"
        ><IconAsterisk class="size-3" aria-hidden="true" />{TRIAL_TERMS}</span
      >
    </div>
    <div class="flex flex-wrap gap-2" role="group" aria-label="Questions you can ask in this demo">
      {#each questions as question (question)}
        <Button
          variant="outline"
          size="xs"
          class="text-secondary-foreground h-auto min-h-7 max-w-full rounded-lg px-3 py-1.5 text-left text-sm leading-snug whitespace-normal shadow-none not-disabled:inset-shadow-none"
          disabled={busy}
          onclick={() => void chat.send(question)}>{question}</Button
        >
      {/each}
    </div>
  </div>
{:else}
  <ChatToolPart {...props} />
{/if}
