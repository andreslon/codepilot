---
paths:
  - 'apps/studio/src/main/**'
  - 'apps/studio/src/preload/**'
  - 'apps/studio/src/shared/**'
---

# Main process

- Every command validates its input with its schema in `INPUTS` (`src/shared/contract.ts`) and returns a type from `Outputs`. Changing the contract shows every place to update: let `bun check` guide you.
- Handlers live in `commands/<group>.ts` and stay thin: check, then call a service in `src/main/`.
- Every path from the interface goes through the guard before the disk: `g.inside(path)` for project files, `g.editable(path)` for shared skills too, `g.notRoot(path)` before deleting or renaming. Never trust a path, a branch name or a URL from the interface.
- Errors are `new StudioError(code, detail)`. The interface translates `error.<code>`; a new code needs its text in both languages.
- Git: read only through `read` in `git.ts`, which turns off what a repository can run. Write through `write`. Copies of pull requests run without hooks.
- Programs: find them with `which` and run them with an argument list (`run.ts`). Never build a shell string from input. Never look for a program in the folder of a project.
- Tokens are encrypted with `safeStorage`. Never send them to the interface, log them or put them in an error.
- A new event needs its type in `Events` and its name in the allowlist of `src/preload`.
- Keep `contextIsolation`, the sandbox and the content security policy as they are.
