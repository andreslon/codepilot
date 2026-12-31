---
paths:
  - 'apps/studio/src/**'
  - 'apps/studio/scripts/**'
---

# Maintainability

Many people will read this code. Write it so a newcomer understands it in one pass.

## Code

- Strict TypeScript, no `any`, no `as` to silence an error: narrow `unknown`, or parse it with Zod.
- Names are whole English words that say what the thing is to the person: `waiting`, `branchWork`, `dropBranchCopy`. No abbreviations such as `cfg`, `btn` or `idx`, except `id`, `url`, `ai`, `pr` and loop counters.
- Small functions with one job. A file that grows past a few hundred lines is a sign to split it by concern.
- Comments say why, in plain short sentences, as the rest of the code does. Do not restate what the code says, and do not leave commented-out code, TODOs without an issue, or logs.
- No nested ternaries: use `if` or a small function. No `console.log`; the main process writes to `log.ts`.
- One way to do each thing. Before writing a helper, search for one: `attempt`, `ask`, `notify`, `call`, `useLoad`, `useScope`, `compact`, `ago`, `baseName`, `isIn`, `pool`, `run`, `read`.
- Delete code that nothing uses, in the same change that made it unused.

## Changes

- One logical change per commit, Conventional Commits in English, the body says why.
- A behaviour change updates its docs in the same commit: `README.md` and `README.es.md` for what people see, `docs/architecture.md` for how it works, `CHANGELOG.md` under `Unreleased`.
- A bug fix starts with a test that fails.
- Keep backwards compatibility of `studio.json` and of the contract between versions: optional new fields, no renames without a migration.

## Flexibility

- Extend through the existing tables instead of special cases: `TOOLS` in `ai.ts` for AI tools, `SHORTCUTS` in `shortcuts.ts`, `GLOBAL` and `OWN` in `App.tsx`, the steps of `Tour.tsx`, the menus in `menu.ts`, the languages in `i18n/`.
- Values that a person might want to change are settings or project fields with defaults, not constants buried in code. Limits that protect the app (sizes, counts, timeouts) are named constants at the top of their module, with a comment.
