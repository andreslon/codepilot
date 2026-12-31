# CodePilot

An agentic development environment (ADE) built with Electron, React and Bun. All the code is in `apps/studio`. The interface says _space_ and the code says _project_: they are the same thing.

Read before changing code:

- [docs/architecture.md](docs/architecture.md): the contract, the main process, the interface and the common changes.
- [docs/conventions.md](docs/conventions.md): code, tests, git, interface, languages and security.
- [docs/security-controls.md](docs/security-controls.md): what a repository, a pull request or a session can and cannot do.

## Commands

Run them from the root of the repository.

| Command          | Does                                             |
| ---------------- | ------------------------------------------------ |
| `bun install`    | Installs the dependencies                        |
| `bun run dev`    | Builds and opens the app                         |
| `bun check`      | Type checks                                      |
| `bun lint`       | Lints                                            |
| `bun fmt`        | Formats; `bun fmt --check` only checks           |
| `bun test`       | Runs every test; `bun test <path>` runs one file |
| `bun run verify` | All of the above and the build, as CI does       |

Use another profile so a test run does not touch real settings: `CODEPILOT_PROFILE=/tmp/codepilot bun run dev`.

## Map

| Path                                  | Holds                                                        |
| ------------------------------------- | ------------------------------------------------------------ |
| `apps/studio/src/shared/contract.ts`  | Every command, its Zod input, its output, and the events     |
| `apps/studio/src/main/commands/`      | One file per group of commands; `guard.ts` checks every path |
| `apps/studio/src/main/`               | Services: git, GitHub, files, sessions, terminals, usage, AI |
| `apps/studio/src/preload/`            | The bridge; events must be in its allowlist                  |
| `apps/studio/src/renderer/state/`     | Interface state and actions                                  |
| `apps/studio/src/renderer/pages/`     | Pages; `parts/` has the pieces they share                    |
| `apps/studio/src/renderer/i18n/`      | `en.json` and `es.json`, with the same keys                  |
| `apps/studio/src/renderer/styles.css` | Every style and the variables of the themes                  |

## Rules that are easy to miss

- The app speaks English and Spanish, and starts in the language of the system. Every visible text is a key in both `en.json` and `es.json`, including `aria-label`, `title` and `placeholder`.
- A new command goes in `INPUTS` and `Outputs` of the contract, then in a handler in `commands/`, with every path checked by the guard.
- Git is read only through `read` in `main/git.ts`, and programs run with an argument list, never a shell string.
- Dialogs are ours (`ask`, `notify`); only folders and files use the dialog of the system (`fs.pick`).
- Lint forbids nested ternaries, `console.log` and missing hook dependencies.
- A bug fix comes with a test that fails without it. Tests use temporary folders, no network and no real AI.
- Conventional Commits in English, one logical change each, and a line in `CHANGELOG.md` under `Unreleased`.
- Commits and pull requests carry no AI attribution: no `Co-Authored-By` of an AI and no "Generated with" line.
