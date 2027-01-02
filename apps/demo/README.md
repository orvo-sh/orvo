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

The investigation follows six evidence milestones on the actual screens:
release marker → native release popover → before/after comparison → retained
failed checkout → 28-span waterfall and pool details → correlated logs and finding.
The release popover replaces the coachmark while open. Tooltips avoid headings,
span names, and detail evidence, respect reduced motion, and never intercept the
highlighted target. Dismiss and Escape allow free exploration; Guide restarts.
Browser Back preserves history; guide Back returns to the preceding evidence.
Navigating elsewhere never forces a return.

The real span panel currently has no trace-to-logs action. A demo-only Vite alias
wraps it with a shared Orvo Button linking to the real Logs page. It carries the
selected trace ID, a range around that request (250ms context on either side), and
ascending order. It works for every retained trace, independently of guide state.
Phone coachmarks sit directly after their target inside the native sheet, so
status, timestamps, and connection evidence remain readable. The native log-detail
Trace link returns to the matching waterfall. No shared app component is modified. A small demo adapter also marks rising
overview error rates as a regression, using the real card’s reverse-trend option.
Scout, live streaming, and write mutations report that they are unavailable.
Manual refresh continues to query the retained records locally.

Fixtures retain 168 unique requests and 676 logs, including eight ordered events
for the featured checkout. Generic requests have coherent three-span waterfalls;
the featured request keeps the real 28-span waterfall. Timestamps are relative to
one page-session clock, versions follow their deployment, and errors occur after
the regressing release. Errors are deliberately retained more densely. A quiet
note distinguishes bounded retained samples and their histogram from full synthetic
traffic aggregates in release charts. There is no claim that 168 objects enumerate
all 6,420 post-release requests. Filtering, sorting, time ranges, suggestions,
refresh, and reverse correlation run locally against these records.

Before accepting changes, walk the built entry point at 1280×720 and 390×844:

- Activate the release marker with keyboard or touch; open its native release link.
- Compare release charts, open Error traces, select the checkout and pool span.
- Follow Correlated logs without typing an ID; confirm eight matching events and
  the narrow time range, then open the pool timeout and read the final finding.
- Follow the native reverse Trace link, use Back, dismiss, explore, and restart.
- Check dark mode, reduced motion, evidence/coachmark collisions, page errors,
  and all network requests. No request should leave the demo origin.

Fixture contracts verify bounded samples, nested span timings, matching trace and
span identities, log ordering, histogram totals, and restrictions. Browser checks
prove integration and layout; fixture tests cannot replace them.
