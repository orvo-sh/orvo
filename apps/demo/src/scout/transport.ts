import type { ChatContextDescriptor } from '@app/lib/chat/types';
import type { ChatTransport, UIMessage, UIMessageChunk } from 'ai';
import { track } from '@repo/analytics';
import { getScoutAnswer } from './answers';
import { replyParts, saveExchange } from './conversations';

export {
  lastAssistantMessageIsCompleteWithApprovalResponses,
  lastAssistantMessageIsCompleteWithToolCalls
} from 'ai';

const getText = (message: UIMessage | undefined) =>
  (message?.parts ?? [])
    .map((part) => (part.type === 'text' ? part.text : ''))
    .join(' ')
    .trim();

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal?.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true }
    );
  });

/** Stands in for the app's `/api/chat` transport and replays recorded answers. */
class DefaultChatTransport implements ChatTransport<UIMessage> {
  #body?: () => { pageContext?: ChatContextDescriptor };

  constructor(options: { body?: unknown } = {}) {
    if (typeof options.body === 'function')
      this.#body = options.body as () => {
        pageContext?: ChatContextDescriptor;
      };
  }

  sendMessages: ChatTransport<UIMessage>['sendMessages'] = async ({
    chatId,
    messages,
    abortSignal
  }) => {
    const prompt = getText(messages.at(-1));
    const answer = getScoutAnswer(prompt, this.#body?.().pageContext ?? null);
    // Never the question itself: people type real details into a box like this.
    track('demo_question_asked', { answer: answer?.id ?? null, answered: !!answer });
    const messageId = `reply-${crypto.randomUUID()}`;
    const parts = replyParts(answer, messageId);
    saveExchange(
      chatId,
      messages,
      { id: messageId, role: 'assistant', parts },
      answer?.title ?? 'Your question'
    );

    return new ReadableStream<UIMessageChunk>({
      async start(controller) {
        const send = (chunk: UIMessageChunk) => {
          if (!abortSignal?.aborted) controller.enqueue(chunk);
        };
        send({ type: 'start', messageId });
        send({ type: 'start-step' });
        await wait(350, abortSignal);

        for (const [index, part] of parts.entries()) {
          if (abortSignal?.aborted) break;
          if (part.type === 'dynamic-tool') {
            const { toolCallId, toolName } = part;
            send({
              type: 'tool-input-available',
              toolCallId,
              toolName,
              input: part.input,
              dynamic: true
            });
            // The sign-up card isn't work being done, so it appears at once.
            if (answer) await wait(480, abortSignal);
            send({
              type: 'tool-output-available',
              toolCallId,
              output: {},
              dynamic: true
            });
          } else if (part.type === 'text') {
            const id = `text-${index}`;
            send({ type: 'text-start', id });
            const words = part.text.match(/\S+\s*/g) ?? [];
            for (let at = 0; at < words.length; at += 3) {
              send({
                type: 'text-delta',
                id,
                delta: words.slice(at, at + 3).join('')
              });
              await wait(28, abortSignal);
              if (abortSignal?.aborted) break;
            }
            send({ type: 'text-end', id });
          }
        }

        send({ type: 'finish-step' });
        send({
          type: 'finish',
          finishReason: 'stop',
          messageMetadata: { finishReason: 'stop' }
        });
        controller.close();
      }
    });
  };

  reconnectToStream = async () => null;
}

export { DefaultChatTransport };
