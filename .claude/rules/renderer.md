---
paths:
  - 'apps/studio/src/renderer/**'
---

# Interface

- Call the main process only with `call('<command>', input)` from `api.ts`, and listen with `window.studio.on`. No Node, no `fetch` to the internet.
- State lives in `state/` (`useApp`, `set`, `get`). Read the space of a page with `useScope()`; never add another project selector.
- Global pages (Home, Agents, Usage, Settings) open with `goEverywhere(page)`. Pages of a space open inside it and keep the second bar.
- Components come from `parts/ui.tsx` and `affect/`: `Button`, `IconButton`, `TextField`, `TextArea`, `Select`, `Segmented`, `Dialog`. Icons are codicons; every icon-only button has a translated `label`.
- Dialogs are `ask` and `notify`. Only folders and files use `fs.pick`.
- Every list has loading, empty and error states (`Skeleton`, `Empty`, `Failed`).
- Styles go in `styles.css` with the theme variables (`--sf`, `--ink`, `--mut`, `--accent`, `--ok`, `--warn`, `--bad`, `--ln`). No inline colors.
- Lint: no nested ternaries (use `if` or a small function), complete hook dependencies, no `console.log`.
