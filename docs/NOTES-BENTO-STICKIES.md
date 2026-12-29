# Dashpie Notes — Bento Sticky Board

## Design direction

Dashpie's main dashboard keeps its existing asymmetric 12-column grid. The Notes route now uses a responsive Bento board of handwritten sticky-note cards. This is a scoped Notes treatment, not a replacement of the global Dashpie design system.

## Interaction and layout

- Notes appear as paper cards with variable spans and heights to create an asymmetric Bento composition.
- On smaller screens, the board collapses to two columns and then one column on very narrow viewports.
- Selecting a sticky note opens the existing Markdown editor/preview panel; note CRUD, project links, and soft-delete behavior remain unchanged.
- The Preview mode renders Markdown on a warm paper surface; Write mode remains a conventional editable Markdown textarea.
- Dashboard Quick Notes uses smaller versions of the same paper cards.
- Card tones and rotations are deterministic from the current note ordering; no random rendering or persistence fields are added.

## Typography and offline behavior

- Caveat Variable is used only for sticky-note titles and content, not the global UI.
- The font is loaded from `@fontsource-variable/caveat` and bundled with the app. It does not require a runtime font CDN request.
- Caveat is distributed under SIL Open Font License 1.1.

## Global design system boundaries

- `DESIGN.md` remains unchanged.
- The app canvas, core surfaces, navigation, buttons, form controls, Geist UI typography, and Barlow Condensed display typography remain unchanged.
- Warm paper colors are local to sticky-note surfaces only.
- No database schema, note model, or sync behavior changes.

## References

1. LogRocket — Bento grids: flexible, uneven compartments, 12-column structure, and responsive breakpoints.  
   https://blog.logrocket.com/ux-design/bento-grids-ux/
2. Spreo — The design behind digital sticky notes: handwriting fonts, natural top-left alignment, slight tilt, and interaction feedback.  
   https://spreo.io/blog/the-design-of-a-digital-sticky-note
3. Fontsource — Caveat: handwriting typeface, self-hosting instructions, and OFL 1.1 license.  
   https://fontsource.org/fonts/caveat/about  
   https://fontsource.org/fonts/caveat/use
4. Google Fonts — Caveat source project.  
   https://github.com/googlefonts/caveat

## Verification checklist

- [ ] Typecheck passes.
- [ ] Existing unit tests pass.
- [ ] Production PWA build passes.
- [ ] Notes can still be created, selected, edited, previewed, saved, and moved to trash.
- [ ] Linked project metadata remains visible on sticky cards.
- [ ] Layout adapts to desktop, tablet, and narrow mobile widths.
- [ ] Caveat font is bundled locally and available offline after app assets are cached.
- [ ] `DESIGN.md` and database schema remain unchanged.
