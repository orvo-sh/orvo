# `@orvo/demo`

Static interactive Orvo demo backed by deterministic Cartlane fixtures and real
`apps/app` Svelte components. Vite builds a Cloudflare-hostable SPA (`dist/`) with
no backend, credentials, database connections, or production analytics. A document
CSP disallows connections; all executable assets, fonts, and images are local.
The final Try Orvo link navigates only when the visitor chooses it.

```bash
pnpm dev:demo
NODE_OPTIONS="--max-old-space-size=850" pnpm build:demo
NODE_OPTIONS="--max-old-space-size=850" pnpm --filter @orvo/demo test
```

Run resource-heavy checks sequentially. To verify without replacing an existing
preview, build with `pnpm --filter @orvo/demo exec vite build --outDir /tmp/orvo-demo-dist`
and serve that directory on a separate loopback port. The CSP is intended for the
static build; Vite's development WebSocket is deliberately blocked.

The optional incident brief sits in a 304px desktop rail beside the actual product.
On phones and tablets it is an inline collapsible brief, with a compact current
question while closed. Overview remains visible on entry; there is no welcome
modal, automatic tooltip, pulse, or compulsory sequence. Visitors can investigate
checkout failures or explore independently.

Four moments structure the case: orient in Cartlane, compare payments-service
v2.14.3, inspect a failed checkout and correlate its logs, then review the finding.
Milestone links navigate directly to real screens. Show me focuses and briefly
outlines a native control only when requested, respecting reduced motion. The
representative checkout is selected because it failed after the release and has
matching spans/logs; all error traces remain accessible. The demo-only deployment
badge says Deployment completed, which describes rollout rather than health.

Observed evidence collects only when the native comparison, selected pool detail,
and matching timeout log detail enter view. The finding requires all three facts:
errors 0.42% → 2.38% and p95 192 → 418ms after the release; a 1.80s pool wait with
20 active/0 idle connections; and the matching connection timeout log. It concludes
that this request failed waiting for a database connection, without claiming the
release caused the regression or inventing a code diff.

Session storage preserves evidence, the brief’s collapsed state, and the last case
URL including filters and selected span. Exploring elsewhere offers Return to
investigation; reopening the brief preserves progress. Restart investigation
explicitly clears evidence and returns to orientation. Storage restrictions are
nonfatal. URLs preserve native selections, filters, and browser history.

The real span panel currently has no trace-to-logs action. A demo-only Vite alias
wraps it with a shared Orvo Button linking to the real Logs page. It carries the
selected trace ID, a range around that request (250ms context on either side), and
ascending order. It works for every retained trace, independently of guide state.
Phone details use full-width native sheets; Return to waterfall restores focus to
the selected span. The native log-detail
Trace link returns to the matching waterfall. No shared app component is modified. A small demo adapter also marks rising
overview error rates as a regression, using the real card’s reverse-trend option.
Scout, live streaming, and write mutations report that they are unavailable.
Manual refresh continues to query the retained records locally.

Fixtures retain 168 unique requests and 676 logs, including eight ordered events
for the featured checkout. Generic requests have coherent three-span waterfalls;
the featured request keeps the real 28-span waterfall. Timestamps are relative to
a tab-session clock preserved across reloads, versions follow their deployment, and errors occur after
the regressing release. Errors are deliberately retained more densely. A quiet
note distinguishes bounded retained samples and their histogram from full synthetic
traffic aggregates in release charts. There is no claim that 168 objects enumerate
all 6,420 post-release requests. Filtering, sorting, time ranges, suggestions,
refresh, and reverse correlation run locally against these records.

Before accepting changes, walk the built entry point at desktop and 390×844:

- Start from Overview, compare the release, and open the representative checkout.
- Verify no pool answer appears before selecting its real waterfall span.
- Inspect the pool, follow Correlated logs, open the timeout, and use the native
  reverse Trace link. Confirm all three facts before the final finding appears.
- Request a hint; verify only the actual target briefly highlights.
- Close the brief, explore elsewhere, resume the saved selected span, and reload.
- Restart and confirm evidence clears; independently explore the full error list.
- Exercise keyboard and touch, dark mode, reduced motion, and unsupported Scout.
- Check page/console errors and network requests; none should leave this origin.

Fixture contracts verify bounded samples, nested span timings, matching trace and
span identities, log ordering, histogram totals, and restrictions. Browser checks
prove integration and layout; fixture tests cannot replace them.
