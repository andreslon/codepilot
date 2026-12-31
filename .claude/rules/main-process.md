---
paths:
  - 'apps/studio/src/main/**'
  - 'apps/studio/src/preload/**'
  - 'apps/studio/src/shared/**'
---

# Main process

Security rules for this code are in `security.md`; these are about its structure.

- Every command validates its input with its schema in `INPUTS` (`src/shared/contract.ts`) and returns a type from `Outputs`. Changing the contract shows every place to update: let `bun check` guide you.
- Handlers live in `commands/<group>.ts` and stay thin: check with the guard, then call a service in `src/main/`. A service never knows about IPC.
- Errors are `new StudioError(code, detail)`. The interface translates `error.<code>`; a new code needs its text in both languages.
- When a command changes projects or sessions, call `c.changed()` so the interface hears it.
- A new event needs its type in `Events` and its name in the allowlist of `src/preload`.
- Data on disk goes through `Store` (`store.ts`), which writes atomically and survives a damaged file. New fields are optional with a default, so old files keep loading.
- Reuse what exists: `run` and `which` (`run.ts`), `read` and `write` (`git.ts`), `pool`, `assertInside` and `isInside` (`paths.ts`), `readHead` for files of others.
- The window, the protocol and the fuses are set in `main.ts` and `electron-builder.yml`; changing them is a security change.
