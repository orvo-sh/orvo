export type DetailFieldValue =
  | { type: "text"; value: string }
  | { type: "number"; value: number }
  | { type: "object"; value: object }
  | { type: "link"; href: string; label: string }
  | { type: "date"; value: Date };

const parseJsonContainer = (raw: string): object | null => {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return null;

  try {
    const parsed: unknown = JSON.parse(trimmed);
    return typeof parsed === "object" && parsed !== null ? parsed : null;
  } catch {
    return null;
  }
};

/**
 * Classifies a telemetry attribute for display. Only objects and arrays (or
 * strings holding them) are expandable; numbers, booleans and plain strings
 * render as-is, even when the string would parse as a JSON primitive.
 */
export const toDetailFieldValue = (value: unknown): DetailFieldValue => {
  if (typeof value === "number") return { type: "number", value };
  if (typeof value === "string") {
    const json = parseJsonContainer(value);
    return json === null
      ? { type: "text", value }
      : { type: "object", value: json };
  }
  if (typeof value === "object" && value !== null) {
    return { type: "object", value };
  }
  return { type: "text", value: value == null ? "" : String(value) };
};
