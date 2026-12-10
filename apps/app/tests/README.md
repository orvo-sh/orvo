# App release tests

Run `pnpm --filter app test` with Docker, Node, Playwright Chromium, and the Go version in `apps/ingest/go.mod`. All product tests gate CI. Go runs the first-telemetry browser journey against disposable Postgres and ClickHouse. To avoid a parallel browser-run port conflict, set `ORVO_E2E_PORT` to a free loopback port. Playwright writes temporary auth state to `tests/.auth`; it is not a checked-in fixture.

| Promise                                                      | Where it is proved                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An authenticated user can see a new app’s first log          | Playwright provisions a disposable app and key, sends OTLP to Go ingest, and reads the row in the app. Setup exercises sign-up, verification, sign-in, and org creation through real auth routes; it provisions a paid entitlement as a fixture rather than calling Stripe. |
| An accepted invite changes access, not just status           | Playwright opens the granted app and tries a sibling; restricted and all-app access have distinct results. App-access integration tests own the permission lifecycle.                                                                                                       |
| Logs lead to the right trace                                 | Playwright follows a trace link and sees root and child spans. ClickHouse integration proves tenant fencing, an identical trace ID in another app, timestamp ties, filters, and empty results.                                                                              |
| Heartbeat misses and recovery do not duplicate notifications | Postgres integration controls time, evaluates through the grace boundary twice, and checks committed incident and notification rows.                                                                                                                                        |
| OTLP request validation is uniform                           | Go integration covers the public HTTP contract across logs, traces, and metrics. Signal-specific field mapping and billing stay in their corresponding Go suites.                                                                                                           |
| Retries reveal flakes                                        | CI permits one Playwright retry to collect a trace; retry-only passes fail the workflow.                                                                                                                                                                                    |

## Keep only release-gating tests

Every product test in this repo must protect a documented release contract. If a failure would not stop a release, or a cheaper reliable test already proves the same outcome, delete it. “Somewhat useful,” “might catch something,” or “used to be in CI” are not reasons to keep a test. Do not move it to a manual suite, skip it, quarantine it, or turn it into a nonblocking check. For an essential flaky test, fix the fixture or exercise the promise at a more reliable boundary before deleting the old test.

Review tests as you review product changes: name the failure a test detects, why that failure warrants blocking a release, and why another test cannot already detect it. Favor four high-value contracts: customer access and privacy, money and quotas, telemetry and persisted product behavior, and user journeys where multiple real boundaries have to agree. An essential test should be allowed to fail on a real defect, not on a copy or layout edit.

## Removed from the release archive

- Browser coverage no longer reruns the password-reset token flow, dashboard layout/editor coverage, or basic destination setup. Real auth and dashboard service coverage stays; the UI suite keeps first telemetry, restricted and all-app invitation, log-to-trace, chart and live controls, MCP auth, and the Scout no-autosend safeguard.
- Dashboard presentation, template merchandising, prompt wording and rendering helpers, generated auth variants, incidental loading states, and internal-only instrumentation assertions are removed. Real dashboard queries still cover template SQL, sample panels, tenant scope, SQL calculations, and saved/pinned bounds.
- Removed overlapping test cases in Logs, alerts, charts, Scout, billing, Slack, and dashboards. Core scoping, interval/cursor boundaries, rate and percentile math, entitlement and concurrency rules, concurrency-safe editor saves, provider event handling, and outbound webhook and upload safety stay in CI.
- Marketing screenshots are assets, not release tests. Their only remaining Playwright tasks live in the [marketing capture tool](../marketing/README.md), with preflight assertions that guard image generation. Standalone non-gating visual checks were deleted.

## Explicit missing release contracts

The billing-backed browser app-creation flow, signal-triggered threshold alert browser journey, webhook delivery retry against a local receiver boundary, previous-release schema upgrades, and the isolated post-deploy write/read canary are not covered by this branch. CI verifies fresh schema boot and deploy health, not a previous-version upgrade or a production write.
