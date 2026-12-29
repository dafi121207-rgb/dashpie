---
name: taste-design
description: Generate premium, non-generic DESIGN.md files for Google Stitch using semantic design rules, explicit anti-pattern bans, and production-ready constraints.
---

# Stitch Design Taste — Semantic Design System Skill

## Overview

Generate and maintain a project-specific `DESIGN.md` optimized for Google Stitch screen generation. Translate visual direction into semantic rules, precise tokens, component behavior, responsive constraints, motion rules, and explicit anti-pattern bans.

The resulting `DESIGN.md` is the single source of truth for Stitch prompts and implementation reviews. Read the existing product requirements and any supplied visual references before defining tokens. Do not replace an explicitly supplied reference with a generic aesthetic.

## Prerequisites

- Google Stitch: https://labs.google.com/stitch
- Optional Stitch MCP Server for supported coding agents.

## Required workflow

1. Inspect the repository, PRD, current UI, and supplied screenshots.
2. State a concise design read: product type, audience, visual language, and reference traits.
3. Define atmosphere and set explicit dials:
   - Creativity / distinctiveness: 1–10
   - Variance: 1–10
   - Motion: 1–10
   - Density: 1–10
4. Map every color to a semantic role with a hex value.
5. Define typography, hierarchy, number formatting, and fallbacks.
6. Define components, states, layout, responsiveness, accessibility, and motion.
7. Encode explicit anti-patterns that prevent generic AI-generated UI.
8. Write or update the root `DESIGN.md`; keep it consistent with the existing product brand.
9. Validate that the document is implementable and does not invent product metrics or features.

## Design rules

### Atmosphere
Use descriptive language for mood, density, variance, and motion. Adapt the dials to the supplied screenshot and product use case rather than applying a fixed preset.

### Color
- Use semantic names and exact hex codes.
- Prefer a stable neutral base and a restrained accent system.
- Avoid generic AI purple/blue neon gradients and glow effects unless explicitly required by the brand.
- Never use pure black (`#000000`) as a large surface; use a calibrated near-black.
- Keep the palette consistent across screens.
- Distinguish primary brand accent from semantic status colors; do not treat every status color as a decorative accent.
- Always define accessible text and focus contrast.

### Typography
- Define display, body, and monospace roles.
- Use controlled scale, hierarchy through weight and color, and readable line-height.
- Avoid Inter as an automatic premium/creative default.
- Avoid generic serif fonts in dashboards and software interfaces.
- Use tabular numerals for metrics and aligned data.
- If the visual reference uses condensed display type, choose a suitable condensed sans for headings while keeping body text highly legible.

### Components
For each major component, define shape, fill, border, elevation, typography, and interaction states:
- Buttons and icon buttons
- Navigation pills and sidebar rail
- Metric panels and dashboard widgets
- Charts, timelines, legends, and data markers
- Inputs, selects, filters, and menus
- Empty, loading, error, offline, and sync states

Cards must communicate hierarchy or group related information. Avoid decorative containers without purpose.

### Layout
- Define a responsive grid and spacing scale.
- Use CSS Grid for dashboard composition.
- Preserve intentional asymmetry where supported by the reference.
- Avoid overlapping content and fragile absolute-position layouts.
- Set a maximum content width and clear mobile collapse behavior.
- Never force three equal cards if the information hierarchy calls for a more expressive grid.

### Responsive behavior
- Design mobile as a first-class experience, not a shrunken desktop.
- Prevent horizontal overflow.
- Keep touch targets at least 44px.
- Collapse dense dashboards into a deliberate single-column order.
- Make navigation accessible on narrow screens.
- Use `min-height: 100dvh` for full-height app shells.

### Motion
- Specify duration, easing, and purpose.
- Prefer restrained, short transitions for dashboard interfaces.
- Animate transform and opacity where practical.
- Respect `prefers-reduced-motion`.
- Do not add perpetual motion that distracts from data or tasks.

### Anti-patterns
Explicitly ban:
- Generic AI-purple/blue gradients and neon glows.
- Pure black full-screen surfaces.
- Decorative gradients without semantic purpose.
- Inter as an unconsidered default in premium visual contexts.
- Generic serif typography in dashboards.
- Emoji as interface icons.
- Equal-card layouts that ignore content hierarchy.
- Fake metrics, fabricated charts, and invented user activity.
- Generic placeholder names and filler marketing copy.
- Horizontal overflow, clipped labels, and inaccessible touch targets.
- Loading spinners where layout-matched skeletons are more appropriate.
- Unexplained motion and animation that ignores reduced-motion settings.

## Required DESIGN.md structure

```markdown
# Design System: [Project]

## 1. Visual Theme & Atmosphere
## 2. Color Palette & Semantic Roles
## 3. Typography Rules
## 4. Component Styling
## 5. Layout Principles
## 6. Responsive Behavior
## 7. Motion & Interaction
## 8. Accessibility
## 9. Anti-Patterns (Banned)
## 10. Stitch Prompt Guidance
```

## Best practices

- Describe what a token does, not only what it looks like.
- Use precise values and stable token names.
- Treat screenshots as evidence of layout, color, and hierarchy—not as permission to fabricate product data.
- Keep the design system consistent with the PRD and implementation.
- If a reference conflicts with a generic rule, preserve the reference's intent and document the exception.
