---
description: Review the current change with every review agent of the project
argument-hint: '[branch or commit range, optional]'
---

Review the change in `$ARGUMENTS`, or the uncommitted change and the commits not in `origin/main` when no argument is given.

Run these agents in parallel on that change and wait for all of them:

- `reviewer` for bugs and conventions
- `security-reviewer` when the change touches `src/main`, `src/preload`, `src/shared`, Markdown or pull requests
- `performance-reviewer` when it touches services, state, lists, polling, terminals or editors
- `accessibility-reviewer` when it touches `.tsx` or `styles.css`
- `translator` when it touches `en.json` or `es.json`

Check each finding against the code yourself before reporting it. Report the confirmed ones ordered by severity, each with `path:line`, the problem and the fix. Then offer to fix them.
