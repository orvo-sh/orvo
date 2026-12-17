import { and, desc, eq, sql, type DB } from "@repo/db";
import { ilike, lt } from "drizzle-orm";
import { chat, chatMessage } from "@repo/db/schema";
import { tool, type UIMessage } from "ai";
import { z } from "zod";

const chunkCharacters = 6_000;
const pageSize = 20;

// Plain evidence text for one stored message. Provider-only state (reasoning, native
// compaction items) is never exposed; tool inputs and outputs are the stored originals.
const evidenceText = (parts: UIMessage["parts"]) =>
  parts
    .flatMap((part) => {
      if (part.type === "text") return [part.text];
      if (part.type === "file")
        return [`[attachment ${part.filename ?? "file"} (${part.mediaType})]`];
      if (!(part.type.startsWith("tool-") || part.type === "dynamic-tool"))
        return [];
      const record = part as Record<string, unknown>;
      const name =
        part.type === "dynamic-tool"
          ? String(record.toolName)
          : part.type.slice("tool-".length);
      return [
        [
          `[tool ${name} (${String(record.state)})]`,
          record.input !== undefined
            ? `input: ${JSON.stringify(record.input)}`
            : "",
          record.output !== undefined
            ? `output: ${JSON.stringify(record.output)}`
            : "",
          typeof record.errorText === "string"
            ? `error: ${record.errorText}`
            : "",
        ]
          .filter(Boolean)
          .join("\n"),
      ];
    })
    .join("\n\n");

// Reads the current chat's original transcript in bounded chunks. The chat id is bound by
// the caller after authorization; every query is also fenced to the organization and app.
const createChatHistoryTool = (
  db: DB,
  scope: { chatId: string; organizationId: string; appId: string },
) =>
  tool({
    description:
      "Read earlier messages of this conversation, including original tool evidence that may no longer be in your context. Without messageId, lists message references (optionally filtered by a case-insensitive text query), newest first. With messageId, returns that message's evidence in bounded chunks; continue with nextOffset.",
    inputSchema: z.object({
      intent: z.string().trim().min(1).max(120),
      query: z.string().trim().min(1).max(200).optional(),
      beforePosition: z.number().int().min(0).optional(),
      messageId: z.string().min(1).max(100).optional(),
      offset: z.number().int().min(0).optional(),
    }),
    execute: async ({ query, beforePosition, messageId, offset = 0 }) => {
      const scoped = [
        eq(chatMessage.chatId, scope.chatId),
        eq(chat.organizationId, scope.organizationId),
        eq(chat.appId, scope.appId),
      ];
      const columns = {
        id: chatMessage.id,
        position: chatMessage.position,
        role: chatMessage.role,
        parts: chatMessage.parts,
      };

      if (messageId) {
        const [row] = await db
          .select(columns)
          .from(chatMessage)
          .innerJoin(chat, eq(chat.id, chatMessage.chatId))
          .where(and(...scoped, eq(chatMessage.id, messageId)))
          .limit(1);
        if (!row) return { error: "Message not found in this conversation." };
        const text = evidenceText(row.parts as UIMessage["parts"]);
        const end = Math.min(text.length, offset + chunkCharacters);
        return {
          messageId: row.id,
          position: row.position,
          role: row.role,
          offset,
          totalCharacters: text.length,
          text: text.slice(offset, end),
          nextOffset: end < text.length ? end : null,
        };
      }

      // One bounded page, newest first. The text query is a database prefilter over the
      // stored parts, then confirmed against the evidence text shown to the model.
      const needle = query?.toLowerCase();
      const rows = await db
        .select(columns)
        .from(chatMessage)
        .innerJoin(chat, eq(chat.id, chatMessage.chatId))
        .where(
          and(
            ...scoped,
            ...(beforePosition !== undefined
              ? [lt(chatMessage.position, beforePosition)]
              : []),
            ...(query
              ? [
                  ilike(
                    sql`${chatMessage.parts}::text`,
                    `%${query.replace(/[\\%_]/g, "\\$&")}%`,
                  ),
                ]
              : []),
          ),
        )
        .orderBy(desc(chatMessage.position))
        .limit(pageSize + 1);
      const page = rows.slice(0, pageSize);
      return {
        messages: page
          .map((row) => ({
            row,
            text: evidenceText(row.parts as UIMessage["parts"]),
          }))
          .filter(({ text }) => !needle || text.toLowerCase().includes(needle))
          .map(({ row, text }) => {
            const at = needle
              ? Math.max(0, text.toLowerCase().indexOf(needle) - 80)
              : 0;
            return {
              messageId: row.id,
              position: row.position,
              role: row.role,
              totalCharacters: text.length,
              preview: text.slice(at, at + 240),
            };
          }),
        nextBeforePosition:
          rows.length > pageSize ? (page.at(-1)?.position ?? null) : null,
      };
    },
  });

export { createChatHistoryTool };
