import { isRuleEditorTool } from "$lib/alerts/editor-schema";
import { isDashboardEditorTool } from "$lib/dashboards/editor-schema";
import type { UIMessage } from "ai";

const prepareChatRequestMessage = (message: UIMessage) => {
  if (message.role !== "assistant") return message;

  const step = message.parts.reduce(
    (index, part, current) => (part.type === "step-start" ? current : index),
    -1,
  );

  // The server owns the full message. Resume with only this step's responses,
  // without echoing accumulated text, tool inputs, or old editor snapshots.
  return {
    id: message.id,
    role: message.role,
    parts: message.parts
      .slice(step + 1)
      .flatMap<Record<string, unknown>>((part) => {
        if (!("toolCallId" in part)) return [];
        const name =
          part.type === "dynamic-tool"
            ? part.toolName
            : part.type.replace(/^tool-/, "");
        const tool = {
          type: part.type,
          toolCallId: part.toolCallId,
          ...(part.type === "dynamic-tool" ? { toolName: part.toolName } : {}),
          state: part.state,
        };
        if (part.state === "approval-responded")
          return [{ ...tool, approval: part.approval }];
        if (
          part.state === "output-available" &&
          (isRuleEditorTool(name) || isDashboardEditorTool(name))
        )
          return [{ ...tool, output: part.output }];
        return [];
      }),
  };
};

export { prepareChatRequestMessage };
