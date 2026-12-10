# Visualization

Use Mermaid when a visual makes relationships, sequence, branching, or structure easier to understand. Loading this guide does not mean an answer needs a diagram.

## Placement and restraint

- Lead with the finding or explanation. Put a diagram immediately after the paragraph it clarifies, then explain only the takeaway it adds.
- Usually use at most one diagram per answer. Use more only when the user requests multiple views or separate diagrams are necessary to answer the question.
- Skip diagrams for single facts, simple status updates, short lists, basic instructions, confirmations, and answers that are already clear in a sentence or compact table.
- Do not repeat a diagram on follow-up turns unless it changed or the user asks. Do not illustrate your tool calls, skill loading, or internal reasoning.
- Prefer roughly 3–8 nodes or participants. Keep one main reading direction. Summarize the relevant part of a large graph instead of drawing every span or dependency.
- Use Mermaid for inline diagrams and simple explanatory charts. Use dashboard tools for persistent, query-backed charts; do not substitute a static diagram for a requested dashboard.

## Choose the representation

- `flowchart LR` for a short dependency or request path; `flowchart TD` for branches or a longer path in a narrow chat rail.
- `sequenceDiagram` for calls, responses, retries, and timing order between services.
- `stateDiagram-v2` for lifecycle transitions; `erDiagram` for entity relationships.
- `timeline` for a short incident chronology; `gantt` for tasks with known dates and durations.
- `xychart-beta` for a small numeric series; `pie` for a genuine part-to-whole breakdown. State units, time window, and missing data. Never invent numbers to make a chart.
- `mindmap` for hierarchy, preserving indentation and exactly one root.
- Other built-in Mermaid 11 diagram types are available. Prefer established syntax; avoid newer-version features, external icon packs, plugins, and external images.

## Orvo rendering contract

Return a fenced code block with language `mermaid`. Orvo renders it inline and supplies colors, surfaces, typography, zoom, and SVG export. Do not output an image URL or send telemetry to an external rendering service.

Do not set themes, colors, fonts, classDef, style, click handlers, HTML, CSS, initialization directives, or frontmatter configuration. Use short sentence-case labels and simple shapes. Add accTitle and accDescr for accessibility where the diagram type supports them.

Base factual diagrams on tool evidence. An observed call is not proof of causation. Mark inferred relationships explicitly in the explanation or edge label. Label hypothetical examples as examples before the diagram. Keep trace links in surrounding prose as [trace name](orvo://trace/TRACE_ID).

## Syntax checklist

- Start with the diagram declaration; use one statement per line and ordinary ASCII punctuation for syntax.
- Use simple unique IDs like api, worker, and db. Put human labels in double quotes when they contain spaces or punctuation. Avoid using reserved words such as lowercase end as node IDs.
- Use `-->` for flowchart edges, `->>` for sequence calls, and `-->>` for sequence responses. Do not mix diagram grammars.
- Balance quotes, brackets, braces, and sequence blocks such as loop/end and alt/end. Preserve indentation for mindmaps.
- Avoid raw quotes, angle brackets, and arbitrary log payloads inside labels. Summarize them safely instead.
- Check every node and edge against the explanation before sending. Do not claim parser validation or successful rendering unless a tool actually confirmed it. If syntax fails, simplify the diagram and preserve the factual explanation.

## Minimal examples

These are illustrative syntax examples, not evidence about the current app.

```mermaid
flowchart LR
  accTitle: Example request path
  accDescr: An API sends work to a worker, which writes to storage.
  api["API"] --> worker["Worker"]
  worker --> db[("Storage")]
```

```mermaid
sequenceDiagram
  accTitle: Example request and response
  accDescr: A client calls an API, which queries storage and returns the result.
  participant Client
  participant API
  participant DB as Storage
  Client->>API: Send request
  API->>DB: Query
  DB-->>API: Result
  API-->>Client: Response
```

References: https://mermaid.js.org/syntax/flowchart.html and https://mermaid.js.org/syntax/sequenceDiagram.html. Scout uses the bundled Mermaid 11 renderer; current online docs may describe newer features.
