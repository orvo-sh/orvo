# Documentation authoring

Pages live in `docs/<category>/<page>.md`. To extend a language guide, add a file at `docs/opentelemetry/<language>/<framework>.md` next to the existing parent file `docs/opentelemetry/<language>.md`. The file path determines the page URL, the plain Markdown URL, and its place in the navigation tree.

Set `title` to the short sidebar label. Give `seoTitle`, `description`, and the opening H1 a specific search intent. Set `updated` to the date of the last substantive edit. The numeric `order` sorts pages within their parent. OpenTelemetry previous and next links follow the resulting tree in depth-first order. Use explicit `previous` or `next` only for a deliberate override such as a cross-section boundary.

OpenTelemetry examples can include these standalone Markdown comments:

- `<!-- otel:framework-links -->` lists a language guide's child pages.
- `<!-- otel:language-links -->` lists the languages and their children on the overview.
- `<!-- otel:otlp-env -->` includes the shared OTLP environment example, with a demo service name based on the page slug.
- `<!-- otel:verify-traces -->` includes the trace verification steps for the same service name.

Reusable examples live in `snippets/opentelemetry/`. Each snippet can be included with `<!-- otel:<filename-without-extension> -->`. Includes expand in both HTML and the plain Markdown route. Keep application setup and framework-specific troubleshooting in the guide itself.

Verify new examples against an OTLP receiver that can decode their payloads. Review the direct HTML and Markdown URLs and run `pnpm --filter site check-types` and `pnpm --filter site build`.
