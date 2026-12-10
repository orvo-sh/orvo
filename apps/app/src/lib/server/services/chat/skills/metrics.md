# Metrics analysis

Load when choosing aggregations, comparing trends, or interpreting metric time series. A simple metric lookup does not need this workflow.

1. Discover actual metric names and metadata through query_metrics or get_alert_metric_options. Inspect the type, unit, supported aggregations, and available service/environment/attribute values. Choose a time window relevant to the question; do not silently treat the tool's last-hour default as a user-selected period.
2. Match the aggregation to the measure. Gauges describe a level; cumulative counters describe accumulated observations and may reset. Use supported rate/increase semantics for traffic or activity over time, rather than summing cumulative samples. Preserve units when reporting rate_per_sec versus rate_per_min. Use current, total, count, avg, or percentiles only when supported and appropriate.
3. Percentiles describe distributions, not averages. Do not average p95 values into a combined p95. Do not compare a percentile in one window with an average in another as if they were the same measure. Explain when only bucketed summaries are available.
4. Keep comparisons consistent in duration, bucket size, environment, service scope, metric, and aggregation. query_metrics supports bounded bucketCount and its groupBy schema; do not invent grouping keys or unsupported query features. Distinguish an actual trend from a change in sampling or scope.
5. Empty or missing samples mean unavailable data, not zero activity or proof of health. Do not fill gaps with fabricated values. Separate observations from inferred causes and avoid causal claims based solely on correlated series.

For Scout token usage, use query_dashboard_panel or live dashboard preview tools with source traces and sum input_tokens, output_tokens, or total_tokens per model call. Never average token counts or add total_tokens to input/output counts. Group by model or provider only where the panel query schema supports it. Do not assume every query_metrics option applies to dashboard queries.

Lead with the finding and state the window, unit, aggregation, and relevant scope. Use a compact table for a few comparisons. Load visualization only when a small explanatory chart adds clarity. Use dashboard building for persistent query-backed charts in the live editor; do not make a static Mermaid chart appear live.
