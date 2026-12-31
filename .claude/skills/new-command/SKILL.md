---
name: new-command
description: Add a command between the interface and the main process of CodePilot Studio, end to end, with its schema, guard, handler, test and texts. Use when a feature needs the interface to ask the main process for something new.
---

# New command

Commands are named `<group>.<action>`, such as `git.status`. Read `docs/architecture.md` (The contract) first.

1. **Contract** (`apps/studio/src/shared/contract.ts`)
   - Add the input to `INPUTS` with Zod. Reuse the schemas at the top: `path`, `id`, `ref`, `sha`, `none`. Limit every string and array (`max`).
   - Add the output to `Outputs`. `void` when nothing comes back.
   - A new event goes in `Events` and in the allowlist of `src/preload`.
2. **Handler** (`apps/studio/src/main/commands/<group>.ts`)
   - Check every path with the guard: `g.inside`, `g.editable` or `g.notRoot`. A path outside the projects needs a reason written in `docs/conventions.md`.
   - Keep it thin: the work goes in a service in `src/main/` (`git.ts`, `github.ts`, `files.ts` and the others).
   - Fail with `new StudioError(code, detail)`. A new code needs `error.<code>` in both languages.
   - When it changes projects or sessions, call `c.changed()` so the interface hears it.
3. **Service**
   - Git: `read` for reading, `write` for changing. Programs: `run` with an argument list.
4. **Tests**
   - The service in `src/main/<service>.test.ts` with a temporary folder.
   - If the command touches paths, add a case to "never touches files outside the projects" in `services.test.ts`.
5. **Interface**
   - Call it with `call('<group>.<action>', input)`, inside `attempt(...)` when the person should see an error.
   - Every new text in `en.json` and `es.json`.
6. Run `bun run verify`, then open the app and use the feature.
