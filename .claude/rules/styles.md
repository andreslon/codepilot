---
paths:
  - 'apps/studio/src/renderer/styles.css'
---

# Styles

- Colours, sizes and radii come from the variables at the top: `--bg`, `--side`, `--sf`, `--sf2`, `--sf3`, `--ln`, `--ln2`, `--ink`, `--mut`, `--brand`, `--accent`, `--ok`, `--bad`, `--warn`. Themes change these, so a raw colour breaks a theme.
- Components of `affect/` take the `--aui-*` variables at the end of the file.
- Class names are short, plain words scoped by their parent (`.spacebar .space`, `.repo > .msgbox`), as the rest of the file does.
- Add styles next to the related ones, or at the end with a comment that says what they are for.
- Animations go inside `@media (prefers-reduced-motion: no-preference)`.
- Leave room for Spanish, which is 20 to 30% longer: no fixed widths on text.
