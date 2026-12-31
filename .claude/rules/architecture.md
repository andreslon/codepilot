# Architecture

These rules apply to every change. [docs/architecture.md](../../docs/architecture.md) explains each part.

## Layers and the direction of dependencies

```
renderer (pages → parts → state → api.ts) ──call──▶ preload ──▶ contract (Zod) ──▶ commands (guard) ──▶ services ──▶ git, AI tools, shells, disk
```

- `src/shared/` is pure TypeScript: no Electron, no Node, no React. Both sides import it; it imports neither.
- `src/renderer/` never imports from `src/main/`, and `src/main/` never imports from `src/renderer/`. The only exception is the JSON of the texts, which the main process reads for the menu and notifications.
- A command in `commands/` checks and delegates. The work lives in a service (`git.ts`, `github.ts`, `files.ts`, `sessions.ts`, `terminals.ts`, `usage/`, `kit.ts`, `projects.ts`). A service does not know about IPC.
- In the interface, pages compose parts; parts read state with `useApp(selector)` and change it with the actions of `state/`. Logic without React (layout of the grid, patches, paths) goes in plain modules with their own tests, like `parts/grid.ts` and `renderer/patch.ts`.

## Where new code goes

| You add                                           | Put it in                                                                     |
| ------------------------------------------------- | ----------------------------------------------------------------------------- |
| Something the main process does for the interface | A command: skill `/new-command`                                               |
| A page about every space                          | `pages/`, opened with `goEverywhere`, in `GLOBAL` of `App.tsx`                |
| A page of one space                               | `pages/Space*.tsx`, in `OWN` and `IN_SPACE` of `App.tsx`, with a tour step    |
| A field of a space                                | Optional field in `ProjectSchema`; `Store.saveProject` keeps it when not sent |
| A setting                                         | `SettingsSchema` with a default, and a control in `pages/Settings.tsx`        |
| An AI tool                                        | Skill `/new-ai-tool`                                                          |
| A language                                        | Skill `/new-language`                                                         |

## Principles

- The contract is the single source of truth for what crosses the bridge. Change it first and let `bun check` show every place to update.
- Prefer extending what exists over adding a parallel path: one store, one dialog system (`ask`, `notify`), one way to run programs (`run.ts`), one way to read git (`read`).
- Keep features optional and local to a space when they can be: new project fields are optional, so old `studio.json` files keep loading.
- No server, no account, no telemetry. The only network calls are to the GitHub API and the public releases of CodePilot.
- Decisions that shape the code are written in the Decisions section of `docs/architecture.md`. Add one when a change makes a new choice.
