# Design System: Dashpie

> Single source of truth for Dashpie UI design, Google Stitch generation, and frontend implementation.
> Reference direction: the user-supplied dark analytics dashboard screenshot (29 December 2026).

## 1. Visual Theme & Atmosphere

**Design read:** a personal workspace dashboard for one owner, expressed as a dense, high-contrast analytics cockpit with a machined, tactile interface. It should feel focused, confident, and data-rich—not like a generic SaaS landing page.

The reference uses a near-black outer canvas, charcoal widget surfaces, compact rounded navigation pills, a narrow icon rail, large condensed section headings, and a deliberately asymmetric dashboard grid. Lime, muted orange, and white are used as meaningful data/status colors inside charts and timelines.

- Creativity / distinctiveness: **8/10**
- Variance: **7/10**
- Motion: **3/10**
- Density: **7/10**
- Primary composition: top navigation + optional left utility rail + asymmetric widget grid.
- Mood: industrial, precise, compact, quietly playful through data visualization.
- The interface is a working application. Prioritize scanability and task completion over decoration.

Do not copy the reference's unrelated labels, profile identity, or fabricated metrics. Use real Dashpie data and meaningful empty states.

## 2. Color Palette & Semantic Roles

Use one coherent charcoal palette. Do not introduce a second gray temperature.

| Token | Hex | Role |
|---|---|---|
| `canvas` | `#090A0B` | Main application background; near-black, never pure black |
| `surface-1` | `#171819` | Primary widget/card surface |
| `surface-2` | `#202122` | Raised panels, popovers, selected navigation |
| `surface-3` | `#292B2C` | Hover and pressed surface |
| `border-subtle` | `#343637` | Quiet structural edge |
| `text-primary` | `#F4F4F0` | Main labels and values |
| `text-secondary` | `#A5A7A4` | Supporting labels and metadata |
| `text-muted` | `#777B78` | Tertiary metadata; never use for essential information |
| `accent-lime` | `#B8E65A` | Primary accent: active state, positive progress, valid/completed state |
| `status-orange` | `#E8A23B` | Semantic warning/attention/invalid state only; not a second decorative brand accent |
| `data-white` | `#F4F4F0` | Neutral data series and high-contrast timeline category |
| `danger` | `#D96B62` | Destructive/error state only |

### Color rules
- Lime is the single primary brand accent.
- Orange is reserved for semantic attention or a clearly distinct data category.
- White is a neutral data series, not an additional accent.
- Do not add purple, blue neon, glow, or gradient accents.
- Do not use pure black `#000000`.
- Do not communicate status through color alone; add text, icon, or shape.
- Charts must use colors only when the category meaning is clear in the legend.

## 3. Typography Rules

- **Display / section headings:** `Barlow Condensed`, weight 700–800; uppercase sparingly, tight line-height. Use for page titles and short widget headings to echo the reference.
- **Body / UI:** `Geist`, weights 400–600; clear, compact, highly legible.
- **Numbers / metadata:** `Geist Mono`, tabular numerals; use for dates, counters, percentages, and aligned values.
- **Fallbacks:** `"Arial Narrow", "Roboto Condensed", sans-serif` for display; `system-ui, sans-serif` for body; `ui-monospace, SFMono-Regular, monospace` for data.
- Self-host fonts where licensing permits; otherwise use a suitable local/system fallback. Do not make a remote font CDN a runtime dependency.
- Avoid Inter as the default, all generic serif fonts, and decorative display faces for dense data.
- Body text should remain comfortably readable; never shrink supporting labels below 12px on desktop or 12px on mobile for essential information.
- Use tabular numerals for metrics and dates.

### Type scale
| Role | Desktop | Mobile | Weight |
|---|---:|---:|---:|
| Page title | 36–44px | 30–34px | 800 |
| Widget title | 18–20px | 17–18px | 700 |
| KPI value | 38–48px | 32–38px | 700 |
| Body | 14–16px | 14–16px | 400–500 |
| Metadata | 12–13px | 12px | 500–600 |

## 4. Component Styling

### App shell and navigation
- Main canvas uses `canvas`.
- Desktop top bar: compact horizontal row, 56–64px high, with rounded navigation pills and a separate profile area.
- Optional left utility rail: 56–64px wide, icon-only, circular or rounded-square targets. Each icon needs an accessible label and tooltip.
- Active navigation: surface-2 fill with text-primary; use a subtle lime indicator rather than a neon glow.
- Mobile: replace the desktop rail/top navigation with a compact top bar and bottom navigation or a clear menu sheet. Do not squeeze all desktop navigation into one row.

### Dashboard grid
- Use CSS Grid with a 12-column desktop layout and explicit widget spans.
- The first row may contain two compact KPI/summary widgets and one wider timeline/agenda widget.
- The next row may contain a wide task/productivity chart beside a medium project or notes widget.
- Let the information hierarchy determine spans. Do not force equal-width cards.
- Widget placement is user-configurable; persist layout in the user's dashboard preferences.

### Widget panels
- Fill: `surface-1`; radius 22–26px; border 1px `border-subtle`.
- Padding: 20–24px desktop, 16px mobile.
- Avoid heavy drop shadows. Use a quiet inset highlight only if it improves edge definition.
- Widget header: compact title, optional metadata, overflow menu.
- Keep the content area visually dominant; controls should not compete with the data.

### KPI / metric panels
- Large value with tabular numerals.
- Short label directly below.
- Optional trend marker uses lime for positive and orange for attention; always include a textual description.
- Never invent metrics. If there is no data, show an honest empty state such as "No activity yet".

### Timeline and charts
- Timeline: horizontal duration pills on a subtle vertical date grid; labels and dates remain readable.
- Use lime for active/healthy work, orange for at-risk/attention, white for neutral category.
- Chart gridlines: low contrast `border-subtle`; avoid excessive ticks and labels.
- Legends must use a marker + text, not color alone.
- All charts need empty, loading, and error states.
- Do not create sample data that could be mistaken for the owner's actual activity. Clearly mark demo data as demo.

### Buttons and controls
- Primary: lime fill with dark text; height 40–44px; radius 999px or 12px depending on context.
- Secondary: surface-2 fill, subtle border, text-primary.
- Icon button: minimum 44×44px hit area, visible hover/focus state, accessible name.
- Active feedback: small scale/brightness change; no glow.
- Filters and selects use rounded pill surfaces, visible selected values, and clear focus states.

### Inputs
- Label above the field.
- Surface: `surface-2`; border: `border-subtle`.
- Focus: 2px lime outline with sufficient contrast.
- Error text appears below the input, not only as a border color.
- Never rely on placeholder text as the only label.

### States
- Loading: skeletons matching the real widget layout.
- Empty: concise explanation plus one relevant action.
- Error: inline message, retry action where safe.
- Offline: clear status label and local-first behavior explanation.
- Sync pending/conflict: visible state and actionable resolution; never imply "Synced" before server confirmation.

## 5. Layout Principles

- Desktop content max-width: 1600px; page gutters 32–48px.
- Desktop dashboard: 12-column CSS Grid, 20–28px gaps.
- Tablet: 8-column grid; collapse utility rail into compact navigation.
- Mobile: one-column widget stack, 16px gutters, 14–18px gaps.
- Keep timeline and chart labels from clipping; provide a deliberate compact chart variant on mobile.
- Avoid horizontal page overflow. A chart may scroll internally only when its data genuinely requires it and the scroll affordance is visible.
- Do not stack decorative absolute-positioned elements over interactive controls.
- Keep consistent spacing tokens: 4, 8, 12, 16, 20, 24, 32, 40, 48px.
- The interface must work with keyboard navigation and touch.

## 6. Responsive Behavior

### Breakpoints
- Small: below 640px.
- Medium: 640–767px.
- Tablet: 768–1023px.
- Desktop: 1024px and above.
- Wide: 1440px and above.

### Rules
- Below 768px, dashboard widgets become a single column in user-defined order.
- KPI pairs may become a two-column subgrid only if each item remains at least 140px wide; otherwise stack.
- Desktop left rail becomes bottom navigation or a menu sheet.
- Top navigation collapses; filters move into a horizontally scrollable filter row or a filter sheet.
- Maintain 44px minimum touch targets.
- Use `min-height: 100dvh`, not `100vh`, for full-height app layouts.
- Respect device safe areas on Android.
- No text or controls may overlap or become clipped at 320px viewport width.

## 7. Motion & Interaction

- Motion intensity: restrained, 3/10.
- Hover/focus transitions: 120–180ms.
- Panel and menu transitions: 180–240ms.
- Use a calm ease-out or spring with moderate damping; avoid bouncy motion.
- Animate transform and opacity where practical.
- Avoid perpetual shimmer/pulse except a brief, meaningful sync indicator.
- Reordering widgets should provide clear drag affordance and keyboard-accessible alternatives.
- Respect `prefers-reduced-motion: reduce`; remove nonessential transitions and entrance motion.

## 8. Accessibility

- Meet WCAG 2.2 AA contrast for text and interactive controls.
- Every icon-only button has an accessible name.
- Use semantic headings and landmarks.
- Provide visible keyboard focus; do not remove outlines without a replacement.
- Never rely on lime/orange/white alone to encode chart meaning.
- Support reduced motion.
- Support Android touch and keyboard navigation.
- Ensure data charts have a textual summary or accessible data representation.

## 9. Anti-Patterns (Banned)

- Pure black `#000000` as a large surface.
- Purple/blue neon gradients, glow shadows, or decorative aurora backgrounds.
- More than one decorative brand accent.
- Generic three-equal-card dashboard layouts when content hierarchy differs.
- Glassmorphism on every panel.
- Heavy shadows or thick generic borders.
- Inter as an automatic premium font choice.
- Serif typography in dashboard/software UI.
- Emoji as interface icons.
- Fake metrics, invented project activity, or fabricated analytics.
- Generic filler copy and marketing clichés.
- Tiny labels, low-contrast metadata, clipped chart labels.
- Horizontal overflow on mobile.
- Motion that distracts from work or ignores reduced-motion settings.
- Desktop-only layout squeezed onto Android.

## 10. Stitch Prompt Guidance

When prompting Google Stitch:
1. Read this file first and treat it as the authoritative design system.
2. Generate a real personal productivity dashboard, not a marketing landing page.
3. Use the near-black canvas, charcoal panels, lime primary accent, and orange semantic attention color.
4. Preserve the asymmetric analytics-cockpit composition from the supplied reference: compact navigation, optional utility rail, KPI widgets, and a prominent timeline/chart.
5. Use realistic component structure but do not fabricate actual user metrics. Use clearly labeled placeholders or empty states.
6. Generate desktop and mobile variants. The mobile version must be deliberately re-composed into a one-column workspace.
7. Keep all tokens and component behavior consistent across generated screens.
