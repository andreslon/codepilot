---
paths:
  - 'apps/studio/src/main/**'
  - 'apps/studio/src/preload/**'
  - 'apps/studio/src/shared/**'
  - 'apps/studio/src/renderer/parts/Markdown.tsx'
  - 'apps/studio/src/renderer/parts/Session.tsx'
  - 'apps/studio/src/renderer/pages/pulls/**'
  - 'apps/studio/electron-builder.yml'
---

# Security

The person opens repositories, pull requests and session files written by others. Treat all of them as hostile. [docs/security-controls.md](../../docs/security-controls.md) maps each control to OWASP.

## Threats and the control for each

| A hostile…              | could try to                                                           | so the code                                                                                                                                |
| ----------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| repository              | run a program through hooks, filters, fsmonitor, `core.*`, a transport | reads git only with `read` in `git.ts`; refuses a repository that names a network folder (`repo-config.ts`)                                |
| pull request            | run its own hooks in its copy                                          | runs git without hooks and fsmonitor inside `worktrees/`                                                                                   |
| pull request            | get merged after the person looked                                     | approves and merges with the `sha` the person saw                                                                                          |
| path or workspace file  | reach files outside the projects, or a network share                   | checks every path with the guard after following links (`paths.ts`, `guard.ts`)                                                            |
| text in a session or PR | inject HTML, scripts or terminal escapes                               | renders Markdown as elements, never HTML; strips control characters from pastes (`paste.ts`)                                               |
| link                    | open a `file:` or `javascript:` URL, or load inside the app            | opens only `http(s)`, outside the app (`app.openExternal`)                                                                                 |
| input to a program      | inject shell or flags                                                  | runs programs with an argument list, finds them with `which`, never in a project folder; refs refuse a leading `-` (`ref` in the contract) |
| interface page          | escape the sandbox                                                     | keeps `contextIsolation`, the sandbox, the content security policy and the Electron fuses                                                  |

## Rules

- Every command validates input with its schema, with limits on every string and array.
- Every path goes through `g.inside`, `g.editable` or `g.notRoot` before the disk. Only the commands listed in `docs/conventions.md` may look outside the projects.
- Tokens are encrypted with the system, never sent to the interface, logged or placed in an error or URL.
- Nothing is imported, pushed, approved, merged or deleted without a click of the person.
- Clipboard: programs in terminals may write it (OSC 52, with a size limit), never read it.
- New network calls, new IPC events, new fuses or new permissions need a reason in the pull request and a line in `docs/security-controls.md`.
- Review with the `security-reviewer` agent before committing a change here.
