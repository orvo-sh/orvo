import { createOpenAI } from "@ai-sdk/openai";

// A deterministic OpenAI Responses endpoint for the real AI SDK provider. Tests choose the
// output items per request and inspect the exact request payloads the SDK sent.
type FakeOutputItem =
  | { type: "message"; id: string; text: string }
  | {
      type: "function_call";
      id: string;
      call_id: string;
      name: string;
      arguments: string;
    }
  | { type: "compaction"; id: string; encrypted_content: string };

type FakeTurn = {
  output: FakeOutputItem[];
  usage?: { input_tokens: number; output_tokens: number };
};

type FakeRequest = {
  model: string;
  input: Array<Record<string, unknown>>;
  stream?: boolean;
  store?: boolean;
  include?: string[];
  instructions?: string;
  tools?: Array<Record<string, unknown>>;
  context_management?: Array<Record<string, unknown>>;
  [key: string]: unknown;
};

const encoder = new TextEncoder();

const responseItem = (item: FakeOutputItem) =>
  item.type === "message"
    ? {
        type: "message",
        role: "assistant",
        id: item.id,
        status: "completed",
        content: [{ type: "output_text", text: item.text, annotations: [] }],
      }
    : item.type === "function_call"
      ? { ...item, status: "completed" }
      : item;

const sseEvents = (turn: FakeTurn, id: string, model: string) => {
  const events: Array<Record<string, unknown>> = [
    {
      type: "response.created",
      response: { id, created_at: 1_700_000_000, model },
    },
  ];
  turn.output.forEach((item, output_index) => {
    if (item.type === "message") {
      events.push(
        {
          type: "response.output_item.added",
          output_index,
          item: { type: "message", id: item.id },
        },
        {
          type: "response.output_text.delta",
          item_id: item.id,
          output_index,
          delta: item.text,
        },
        {
          type: "response.output_item.done",
          output_index,
          item: { type: "message", id: item.id },
        },
      );
    } else if (item.type === "function_call") {
      events.push(
        {
          type: "response.output_item.added",
          output_index,
          item: { ...item, arguments: "" },
        },
        {
          type: "response.output_item.done",
          output_index,
          item: { ...item, status: "completed" },
        },
      );
    } else {
      events.push(
        {
          type: "response.output_item.added",
          output_index,
          item: { type: "compaction", id: item.id },
        },
        { type: "response.output_item.done", output_index, item },
      );
    }
  });
  events.push({
    type: "response.completed",
    response: {
      usage: turn.usage ?? { input_tokens: 100, output_tokens: 10 },
    },
  });
  return events;
};

const createFakeOpenAI = (
  respond: (
    request: FakeRequest,
    index: number,
    signal?: AbortSignal,
  ) => FakeTurn | Response | Promise<FakeTurn | Response>,
) => {
  const requests: FakeRequest[] = [];
  const fetch = async (_url: RequestInfo | URL, init?: RequestInit) => {
    const request = JSON.parse(String(init?.body)) as FakeRequest;
    const index = requests.push(request) - 1;
    const turn = await respond(request, index, init?.signal ?? undefined);
    if (turn instanceof Response) return turn;
    const id = `resp_${index}`;
    if (!request.stream) {
      return Response.json({
        id,
        created_at: 1_700_000_000,
        model: request.model,
        output: turn.output.map(responseItem),
        usage: turn.usage ?? { input_tokens: 100, output_tokens: 10 },
      });
    }
    return new Response(
      new ReadableStream({
        start: (controller) => {
          for (const event of sseEvents(turn, id, request.model)) {
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify(event)}\n\n`),
            );
          }
          controller.enqueue(encoder.encode("data: [DONE]\n\n"));
          controller.close();
        },
      }),
      { headers: { "content-type": "text/event-stream" } },
    );
  };
  return {
    requests,
    model: (modelId = "gpt-5") =>
      createOpenAI({
        apiKey: "test-key",
        fetch: fetch as typeof globalThis.fetch,
      }).responses(modelId),
  };
};

export { createFakeOpenAI, type FakeRequest, type FakeTurn };
