# Architecture

CodePilot is an agentic development environment built with Electron. All the code is in `apps/studio`.

The interface says _space_ and the code says _project_: they are the same thing. _Agents_ in the interface is the page of running sessions (`pages/Parallel.tsx`).

```mermaid
flowchart LR
  subgraph renderer["Interface (sandboxed)"]
    pages["pages, parts"] --> state["state/"]
    state --> api["api.ts"]
  end
  subgraph main["Main process"]
    channel["studio channel: Zod"] --> commands["commands/: path checks"]
    commands --> services["files, git, github, kit, projects, sessions, terminals"]
    worker["usage thread, search thread"]
  end
  api -- "command, input" --> preload["preload"] --> channel
  services -- "events" --> preload
  services --> tools["git, AI tools, shells"]
  worker --> logs["session files of Claude and Codex"]
```

## The contract

`src/shared/contract.ts` is the center. It holds each command, its Zod input, its output, and the events. Both sides take their types from it, so a change there shows every place to update.

1. The interface calls `call('git.status', { path })`.
2. The main process finds the schema in `INPUTS`, rejects what does not match, and runs the handler in `commands/`.
3. `commands/guard.ts` checks that every path is inside a project (`inside`) or inside the shared skills (`editable`). Then the handler calls a service.
4. The answer is `{ ok: true, value }` or `{ ok: false, code }`. The interface translates the code (`error.*`).

Events go the other way: `term.data`, `term.changed`, `sessions.changed`, `files.changed`, `usage.progress`, `update.state` and `open.session`.

## Main process

| File                              | Does                                                                          |
| --------------------------------- | ----------------------------------------------------------------------------- |
| `main.ts`                         | Window, `app://` protocol, start and end, and Awake (`powerSaveBlocker`)      |
| `updater.ts`, `versions.ts`       | New versions from GitHub releases. See _Updates_ below                        |
| `account.ts`                      | The GitHub token, encrypted by the system                                     |
| `watchers.ts`, `attention.ts`     | Changes in the folders in use, and notifications                              |
| `commands/`                       | One file for each group of commands. `guard.ts` has the path checks           |
| `paths.ts`                        | Decides if a path is inside a folder                                          |
| `repo-config.ts`                  | Refuses a repository that names a folder of another computer                  |
| `read-head.ts`                    | Reads files of others: only normal files, and up to a limit                   |
| `run.ts`                          | Finds and runs programs, never from the folder of a project                   |
| `search.ts`                       | Text search in its own thread, with a time limit                              |
| `files.ts`, `git.ts`, `github.ts` | Disk, git and the GitHub API. `fs.paste` saves a pasted picture               |
| `ai.ts`                           | How to find, start and resume each AI tool                                    |
| `terminals.ts`                    | Terminals (node-pty), for shells and AI tools                                 |
| `sessions.ts`                     | Joins session files with open terminals, and says which sessions work or wait |
| `usage/`                          | Reads session files in a worker thread, only the new part of each one         |
| `kit.ts`                          | Agents, skills, rules and instructions                                        |
| `store.ts`                        | Projects and settings in `studio.json`, written atomically                    |

## Interface

- `state/` is one small store read with `useApp(selector)`: `store.ts` holds it, `navigation.ts`, `tabs.ts`, `sessions.ts` and `messages.ts` change it, and `start.ts` loads it and keeps the layout for the next start.
- `pages/` are the views of the left bars: the ones about every space, and `Space*.tsx` with the pages of one space. `parts/SpaceBar.tsx` is the bar of spaces. `parts/` are the pieces of the workbench.
- `main/menu.ts` builds the menu bar of macOS, again when the language changes. It only shows the shortcuts: each item sends `menu.run`, and `runMenu` in `shortcuts.ts` does what the keys do.
- `pages/Welcome.tsx` is the first run: theme, AI, spaces and GitHub. Help > Set up again shows it once more.
- `answer` in `main/ai.ts` asks an AI tool for one reply without a terminal, as the commit message does. The prompt goes on the standard input, so cmd.exe never reads it.
- `parts/grid.ts` has the rules to divide the center, without React, so they are easy to test. `Groups.tsx` draws them.
- `paths.ts` compares and shows paths. `shortcuts.ts` has every shortcut in one table.
- `themes.ts` has the themes and turns one of VS Code into ours. `look.ts` puts it on the variables, the editor and the terminals. A test checks that every theme can be read.
- `parts/Tour.tsx` is the guided tour. A step names the part of the window it lights, so a new page needs one step and its two texts.
- `fs.pick` opens the dialog of the system to choose folders or a workspace file. The interface cannot list the disk outside the projects.
- `ask` and `notify` in `state/messages.ts` are the only other dialogs. `parts/Bubbles.tsx` draws every `title` and the errors of the forms. Monaco and the terminal use them too, and `log.ts` stops `alert`, `confirm` and `prompt`.
- `reposIn` in `main/projects.ts` says where git works in a folder: the folder, or the repositories inside it. The interface reads it with `useRepos`.
- `shared/signature.ts` removes the lines where an AI names itself, and `main/ai.ts` starts Claude Code with that turned off.
- `renderer/affect` holds components copied from [affectUI](https://github.com/flohoeller/affectui) (MIT, commit `7d3bca6`, licence in the folder). Most of the app uses them through `parts/ui.tsx`. They take their colors from the `--aui-*` variables in `styles.css`.
- `renderer/motion.ts` builds the animations in the Lottie format and `parts/Motion.tsx` plays them. It loads the light player of `lottie-web` because the full one needs `eval`, which the content security policy forbids.
- `renderer/patch.ts` reads the diff of GitHub and gives each line its place. A comment being prepared keeps the text of its line: when the code changes, it is not published in the wrong place. `renderer/drafts.ts` keeps what is not published yet on this computer.
- `shared/reviews.ts` names the folder where an AI reviews a pull request. The page of the pull request finds the session by that name.
- `styles.css` starts with the variables for colors, sizes and radii. Everything else uses them.

## Decisions

- **AI tools run as they are**, in a terminal. The app reads the files they write to show the chat. It needs no API key and keeps no copy. The formats are not public, so unknown lines are ignored.
- **A quiet terminal means the AI stopped.** With a tool call still open, it waits for the person.
- **Hundreds of projects.** Only the folders of the projects in use are watched, up to 30, git and GitHub run eight at a time, and lists have limits.
- **Repositories are untrusted.** Reading one never runs what it names. [Security controls](security-controls.md) has the details.
- **Pull requests are reviewed in a copy.** It lives in `worktrees/<project>/<repository>-<number>-<commit>`, so it is always the commit on the screen. A new one replaces the old one, except when it has changes.
- **An AI can work apart, on its own branch.** `sessions.start` with `branch` makes a git worktree in `branches/<project>/<repository>-<branch>` and starts the AI there. Unlike the copies of pull requests, the hooks of the repository run, because the code is the person's. `git.dropBranch` takes the folder away and keeps the branch.
- **Each space can have tasks, a budget and its own place in the bar.** They are optional fields of the project: `tasks`, `budget` (output tokens per day or per 7 days, checked by `renderer/state/budget.ts`) and `hidden`. `projects.order` keeps the order the person drags.
- **No database.** One JSON file is enough, and people can read it.
- **A pasted picture becomes a file.** AI tools read files, not the clipboard. `fs.paste` saves PNG, JPEG, GIF and WebP up to 10 MB in `codepilot-pasted` in the temporary folder of the system, readable only by the person, and the message gets its path.

## Updates

`updater.ts` looks 15 seconds after the start and then every 4 hours. The setting `updates` is `auto`, `ask` (the default) or `off`.

- **Windows and the AppImage** download the new version with `electron-updater` and replace themselves: now, when the app closes, or later.
- **macOS and the `.deb`** cannot replace themselves while the app is not signed. The app reads the latest GitHub release and offers the installer for the system and processor.

`latest*.yml` from each build goes into the release, so `electron-updater` finds the version.

## Installers and pictures

- `scripts/prebuilds.mjs` runs after packing and keeps only the node-pty binaries of the system and processor of the build. Without it, macOS warns that the app is for Intel.
- The `Installers` workflow builds on each tag `v*`, checks that the tag matches the version, and publishes a GitHub release. macOS builds are signed ad hoc so Apple silicon opens them.
- `scripts/screenshots.mjs` creates made-up spaces, sessions and changes in a temporary home, opens the built app there, and saves `docs/images` with the pictures and `demo.gif`. Run it after `bun run build` when the interface changes.

## Common changes

**A command:** add its input to `INPUTS` and its output to `Outputs`, write the handler, call it with `call(...)`, and test the service.

**An AI tool:** add its id to `AI_IDS`, its entry to `TOOLS` in `ai.ts` and its mark in `parts/ui.tsx`. To show its usage, add a line parser in `usage/parse.ts`.

**A language:** copy `i18n/en.json`, translate it, and add it in `i18n/index.ts`, `SettingsSchema`, and `TEXT` in `main.ts`, which uses the same files for the texts of the system.

## Data folder

`%APPDATA%/CodePilot Studio`, `~/Library/Application Support/CodePilot Studio` or `~/.config/CodePilot Studio`:

| File               | Holds                                                                               |
| ------------------ | ----------------------------------------------------------------------------------- |
| `studio.json`      | Projects, settings and the encrypted GitHub token                                   |
| `window.json`      | Place of the window                                                                 |
| `usage-index.json` | Numbers and the first characters of each message, to avoid reading everything again |
| `worktrees/`       | Copies of pull requests under review                                                |
| `branches/`        | Branches where an AI works apart from the files of the person                       |
| `logs/studio.log`  | Errors, slow actions and clicks                                                     |

For tests, `CODEPILOT_PROFILE` sets another data folder. It works only in development.
