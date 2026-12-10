import type { MermaidConfig } from "mermaid";

// Mermaid has global configuration. Keep initialization and rendering together
// so concurrent messages cannot overwrite another diagram's theme mid-render.
let pending = Promise.resolve();

const renderMermaid = (code: string, config: MermaidConfig) => {
  const result = pending.then(async () => {
    const mermaid = (await import("mermaid")).default;
    mermaid.initialize({
      ...config,
      securityLevel: "strict",
      startOnLoad: false,
    });
    return mermaid.render(`scout-${crypto.randomUUID()}`, code);
  });
  pending = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
};

export { renderMermaid };
