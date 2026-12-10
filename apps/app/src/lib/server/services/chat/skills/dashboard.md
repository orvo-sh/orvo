# Dashboard building

Load when designing or substantially changing a dashboard in the connected live editor. A simple rename or lookup does not need this guide.

1. Read get_dashboard_editor and inspect the available sources and panel schema. The unsaved visible editor is authoritative. Preserve the user's existing panels and edits. Apply editor operations sequentially with the latest revision.
2. Turn the user's question into a few useful panels: summary numbers for magnitude, time series for change, grouped bars for comparisons, and a table for details. Choose only supported panels and queries. Avoid several panels that restate the same measure.
3. Match the measure to the data source. Scout token usage comes from traces and sums input_tokens, output_tokens, or total_tokens per model call. Never average token counts or add total_tokens to input/output tokens. Group by model or provider for breakdowns. For other measures, inspect metric options and preserve their aggregation semantics.
4. Preview against real telemetry. No matching data means unavailable, not zero. Do not fabricate panels' values, recipients, service names, filters, or successful operations.
5. Arrange a compact summary row followed by related charts and detailed lists. Use layout_dashboard to arrange multiple panels atomically. The grid has 24 columns, zero-based coordinates, and built-in gaps. Adapt panel widths and heights to content and the actual available canvas width.
   Equal splits: four stats use x=0,6,12,18 with w=6; three panels use w=8; two charts use x=0,12 with w=12; full-width lists use w=24. Ensure x+w <= 24 and start the next row at the previous y+h. Coordinates are grid cells, not pixels or CSS row numbers. Keep row heights consistent and avoid accidental gaps.
6. After adding panels or changing layout, call review_dashboard_layout, assess the returned arrangement, and correct cramped charts, uneven rows, empty gaps, or weak grouping. Review again after corrections. Do not treat the call alone as design approval.
7. Save when the user requested creation, configuration, updating, or saving and the required layout review is current. Leave suggestions and drafts unsaved. Claim success only after a successful tool result. Stop using editor tools if the editor closes.

Keep persistent data charts in the dashboard. An explanatory Mermaid diagram in chat is optional and should clarify a separate concept, not repeat the dashboard. Follow all system permission and approval rules; this guide does not change them.
