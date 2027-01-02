import type { z } from "zod";

/**
 * Turns a validation error into readable sentences instead of Zod's JSON.
 * Issues on a listed panel name the panel, since its index means little in chat.
 */
const describeIssues = (error: z.ZodError, panels: { title: string }[] = []) =>
  error.issues
    .map(({ path, message }) => {
      const panel =
        path[0] === "panels" && typeof path[1] === "number"
          ? panels[path[1]]
          : undefined;
      const field = (panel ? path.slice(2) : path).join(".");
      const subject = panel
        ? `Panel "${panel.title}"${field ? ` (${field})` : ""}`
        : field;
      const sentence = message.endsWith(".") ? message : `${message}.`;
      return subject ? `${subject}: ${sentence}` : sentence;
    })
    .join(" ");

export { describeIssues };
