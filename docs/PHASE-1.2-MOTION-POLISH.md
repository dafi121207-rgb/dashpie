# Phase 1.2 — Motion Polish

## Status and scope

This phase adds restrained interface motion to the existing Dashpie PWA. It is an additive layer only.

- Preserve `DESIGN.md` unchanged.
- Preserve the existing color, typography, spacing, radius, and component styling tokens.
- Do not add an animation dependency; native CSS is sufficient for the current interactions.
- Do not change workspace data, database schema, routes, or feature behavior.
- Keep the existing `prefers-reduced-motion` accessibility fallback.

## Implemented motion

| Surface | Motion |
| --- | --- |
| Page views | Short fade and subtle vertical entrance |
| Dashboard widgets | Small staggered entrance on view mount |
| Project/note cards and modal lists | Short, limited staggered entrance |
| Modal | Backdrop fade and restrained panel fade/scale |
| Error and empty states | Brief entrance feedback |
| Loading skeleton | Low-contrast opacity pulse |
| Sync indicator | Spinner rotates only while the state is syncing |
| Controls | Short color, surface, border, and press feedback |
| Navigation | Active indicator entrance and touch press feedback |

The animation layer is loaded after `style.css` from `src/main.tsx`, so it can use existing design tokens without modifying the base stylesheet or design system.

## Motion constraints

- Short UI feedback; existing 150ms/210ms timing and easing tokens are reused.
- Prefer transform and opacity for entrance effects.
- No continuous decorative animation.
- No scroll hijacking, pinned sections, parallax, or animated background.
- Reduced-motion preference disables nonessential animation through the existing global stylesheet rule and the motion layer's `no-preference` gate.
- On mobile, entrance delays are removed to keep content immediately available.

## External references

1. Apple Human Interface Guidelines — Motion: purposeful motion, clear feedback, and consistency with user expectations.  
   https://developer.apple.com/design/human-interface-guidelines/motion
2. MDN — CSS performance: limit unnecessary animation and prefer efficient CSS animation patterns.  
   https://developer.mozilla.org/en-US/docs/Learn_web_development/Extensions/Performance/CSS
3. MDN — `prefers-reduced-motion`: respect the operating-system preference to minimize nonessential motion.  
   https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/%40media/prefers-reduced-motion
4. web.dev — CSS transitions: use transitions deliberately and account for performance and accessibility.  
   https://web.dev/learn/css/transitions
5. Motion for React — Transitions and layout animation: reference for timing, easing, and layout-motion patterns; no Motion runtime was added to this phase.  
   https://motion.dev/docs/react-transitions  
   https://motion.dev/docs/react-layout-animations

## Verification checklist

- [ ] Typecheck passes.
- [ ] Existing unit tests pass.
- [ ] Production build passes.
- [ ] Route changes and dashboard mount do not change layout dimensions.
- [ ] Modal entrance works with each existing modal.
- [ ] Sync spinner only runs while syncing.
- [ ] Reduced-motion preference removes nonessential motion.
- [ ] Mobile viewport does not gain horizontal overflow.
- [ ] `DESIGN.md` remains untouched.
