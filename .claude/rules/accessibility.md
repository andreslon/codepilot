---
paths:
  - 'apps/studio/src/renderer/**/*.tsx'
  - 'apps/studio/src/renderer/styles.css'
---

# Accessibility and interface quality

- Every control is a real `button`, `a`, `input` or a component of `affect/`, never a clickable `div`.
- Every icon-only button has a translated `label`; every field has a `label` or `aria-label`; groups have `role="group"` and a label.
- Everything works with the keyboard: Tab order follows the screen, Escape closes dialogs and menus, Enter confirms, focus is visible and returns where it was after a dialog.
- State is not shown by colour alone: a dot has a `title` and the same text for screen readers.
- Text contrast is at least 4.5:1 on every theme; check light and dark.
- Live changes use `role="status"` or `role="alert"`; progress uses `role="progressbar"` or `role="meter"` with its values.
- Motion respects `prefers-reduced-motion`: wrap animations in `@media (prefers-reduced-motion: no-preference)`.
- Every list has loading, empty and error states; the empty state says what to do next.
- Check each change in English and Spanish, in a small window, and with a profile without spaces.
