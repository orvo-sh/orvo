# Designing Orvo

Orvo is a tool for technical users. Make the next action, the current state, and the data legible. Remove anything that doesn't help with one of those. Quiet doesn't mean empty: use proportion, typography, alignment, and believable data to give the page substance.

## Start with the closest Orvo screen

- Find a shipped screen that solves the same problem. Match its spacing, type scale, weights, controls, and interaction before adding anything new. Use dashboard panel headers for another panel, the existing time-range picker for another time filter, and the members table or app multi-select rather than inventing new controls.
- Look at what the reference leaves out. The Heartbeats detail is a reference for a cardless detail page; not every section needs a card. Use the shared page container for left-aligned titles and consistent gutters instead of aligning individual pages by hand.
- For a redesign, say what's wrong, what you'd remove, what you'd keep, and what existing pattern you'd borrow. Review that direction before implementation when asked. Don't use a focused fix as a reason to restyle the surrounding page.

## Hierarchy, controls, and copy

- Use one readable font size throughout app screens: `text-sm` (14px). No tiny labels, metadata, helper text, or chart ticks, and no oversized headings or metric values. Establish hierarchy through weight, color, spacing, and grouping, not changes in font size. The one exception is the Home greeting, which is `text-lg`.
- Prefer one obvious primary action. Move lower-frequency row actions into the existing overflow menu, but keep meaningful state visible. Dashboards is the example: Pin lives in the menu; a muted pin beside the title says it's already pinned. Don't make users open a menu just to learn the current state.
- Use compact controls, real field labels rather than section-sized labels, sentence case, and icons that carry meaning. A plain Save or Send invite usually doesn't need an icon. For nested pages, use the shared breadcrumb and a spaced chevron icon, not a literal greater-than character.
- Don't narrate the UI. A label, field, and clear action are usually enough. Skip dialog descriptions and section introductions that only restate the title. Explain consequences, constraints, and unfamiliar choices. When a field needs help, use the shared muted `FieldDescription` with the filled info icon; don't add bare tiny helper text.
- Put an explicit Save next to the field it affects when the edit is independent (Settings name). An already-committing action such as picking a logo shouldn't require a second Save; give feedback when it succeeds or fails. Hide a section with nothing useful to say, such as pending invites when there are none, but keep a useful empty state if it gives the user a next step.
- Be compact, not cramped. Use neutral surfaces, thin borders, restrained color, and the existing type scale (Inter Variable by default). Avoid stacked card chrome, purple-heavy accents, glass effects, or decorative gradients on basic product screens. Keep keyboard navigation and visible focus; don't make a meaningful state depend on color alone. A desktop tool pane may not need a title that repeats its trigger, while the same pane as a mobile sheet may need a heading. Scout history is the example; show that its trigger is active while open.

## Interaction and feedback

- Keep geometry, focus, and selection stable while async work runs. The Find list is the reference: fixed list height, no sliding results, keep old results readable until replacements arrive, avoid jumping to Scout when typing, replace the magnifier with the spinner, and leave the shortcut hint alone.
- Preserve a control's width, placement, and visual weight while busy. Use shared button loading to replace an existing icon (`data-slot="button-icon"`) without shifting the label; keep action labels stable by default. A distinct status can earn a different label: collapsed Find says “Navigating…” but keeps its normal white treatment.
- Use toasts for transient client-action outcomes (for example pinning, logo changes, or failed Scout navigation) instead of injecting a page-level error block. Keep field-specific validation near the field when that helps someone fix it. A failed page load uses the route error state, not a toast in place of a page.
- Motion should explain something. A sidebar edge fade signals that there's more to scroll; it doesn't decorate every container. Scout's rainbow belongs on the sparkle, not the whole row. Respect reduced motion. For discovery, one real example can beat an instructional label: the Find Scout row shows a quoted prompt with muted quotation marks instead of “Ask Scout to navigate.”

## Charts, marketing, and screenshots

- Pick charts for the question, not variety. Provide units, meaningful labels and tooltips, and distinguish series. A single neutral/accent series is fine; multiple gray lines aren't. Reserve status colors for actual thresholds and pair them with readable values or labels.
- Use the real panels and current app chrome in showcases. Demo telemetry should look connected: recognizable services, realistic irregularity and spikes, related logs and traces, and numbers that agree across views. Never introduce a fake capability or change the product just to make a screenshot.
- Docs captures should match their neighbors in framing, theme, density, and demo story. Use synthetic data, no customer or account data. Prefer a clean view over arrows pointing at obvious controls. If an annotation genuinely teaches something, check its alignment at the published size.
- The marketing site can be more expressive than the app. Give each section one job and a headline that makes the capability legible without the screenshot. Let the brand motif do one thing well (for example the crayon ribbon that opens and closes the homepage) instead of adding decorative borders, gradients, and lines on top. The main button on the site is `variant="ink"`; crayon colors are for drawings, not controls. Crayon belongs where people arrive or leave (homepage, blog index, pricing, page not found). Keep docs, articles, and legal pages calm.

## Reference patterns in the repo

| For                                                             | Start here                                                                                                                   |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Stable async state, keyboard selection, and small Scout accents | [Sidebar Find](../apps/app/src/routes/%28dashboard%29/a/%5Bapp_id%5D/_components/app-sidebar/app-sidebar-find.svelte)        |
| Page gutter and title alignment                                 | [Page container](../apps/app/src/routes/%28dashboard%29/a/%5Bapp_id%5D/_components/page-container/page-container.svelte)     |
| Cardless detail layout                                          | [Heartbeat detail](../apps/app/src/routes/%28dashboard%29/a/%5Bapp_id%5D/heartbeats/%5Bheartbeat_monitor_id%5D/+page.svelte) |
| Real product captures and fixtures                              | [Marketing capture tests](../apps/app/tests/marketing/)                                                                      |

## Implementation and review

- Use SvelteKit, Tailwind v4, and the shared shadcn-svelte primitives in `@repo/components/ui/*`. Prefer named imports, compose rather than wrap, and use the shared form and button states instead of raw controls or page-local imitations. Keep package exports synced when adding a primitive.
- Use `@repo/components/styles.css` and CSS variable tokens. Start with layout and spacing, not restyling a primitive. Prefer `bg-background`, `bg-card`, `bg-muted`, `text-foreground`, `text-muted-foreground`, and `border-border` to one-off values.
- Each app owns `src/app.css`. Import shared styles there and add explicit Tailwind `@source` entries for workspace packages; don't rely on autodetection. After changing styling, check the emitted CSS or build output. A type check doesn't prove the styles exist.
- Review the rendered UI, not just the patch. Compare against the reference at desktop and narrow widths. Try keyboard and pointer, then check loading, empty, error, disabled, and long-data states that apply. For screenshots, inspect the exported image at its published crop.
