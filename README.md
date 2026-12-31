# CodePilot

**An agentic development environment (ADE).** One window for every space and every AI: code, AI sessions, git, pull requests, skills and usage.

An IDE puts the editor at the center. An ADE puts the AI agents there: you start, follow and review their sessions across all your spaces, and the editor, the terminal and git are at hand to check and finish their work.

Windows, macOS and Linux. English and Spanish. Free and open source. [Leer en español](README.es.md).

![A file and an AI session side by side, with the changes of the branch](docs/images/workbench.png)

> Version 0.2, in daily use on macOS and Windows. Linux installers are built on every release: if you use it there, tell us how it goes.

## Download

Get the installer for your system from the [latest release](https://github.com/andreslon/codepilot/releases/latest):

| System  | File                                                 |
| ------- | ---------------------------------------------------- |
| macOS   | `-arm64.dmg` for Apple silicon, `-x64.dmg` for Intel |
| Windows | `.exe`                                               |
| Linux   | `.AppImage`, or `.deb` for Debian and Ubuntu         |

The installers are not signed yet. On macOS, allow the app in System Settings > Privacy & Security the first time. On Windows, SmartScreen asks you to confirm.

## Run from the source

You need [Bun](https://bun.com) 1.5+ and git 2.31+, and at least one AI tool: Claude Code, Codex, Gemini CLI, GitHub Copilot CLI or OpenCode.

```bash
git clone https://github.com/andreslon/codepilot.git
cd codepilot
bun install
bun run dev
```

`bun run dist` creates an installer for your system in `installers/`. `bun scripts/screenshots.mjs` in `apps/studio` takes the pictures of this page with made-up spaces and sessions. A tag like `v0.2.8` makes the `Installers` workflow build the ones of macOS, Windows and Linux and publish them in a GitHub release. They are not signed, so the system warns you the first time.

## What you can do

|                   |                                                                                                                                                                                                                                                                                               |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **First run**     | Choose a theme with a live preview, the AI and the language, add your first spaces, and, if you want, a GitHub token.                                                                                                                                                                         |
| **Spaces**        | One or several folders each, with or without git. They sit on the left edge: drag them to order them, hide the ones you use less. A green dot when one is in use, orange when it waits for you, red when its GitHub checks failed. `Ctrl+O` searches hundreds. Opens `.code-workspace` files. |
| **AI sessions**   | As conversation or terminal. Finds the sessions you already have and continues them (Claude and Codex). Paste or drop pictures and files. Start one in its own branch, in a copy of the repository, so the AI does not touch your files. Home and the Dock count the ones that wait for you.  |
| **Agents**        | Every session running now, in every space, with the ones that wait for you first.                                                                                                                                                                                                             |
| **Code**          | Editor, search, terminals, changes, history and branches. The AI of the space writes the commit message and the pull request, in the style of the repository. From a diff, ask the AI about the selected lines. Drag a tab, a file or a session to an edge to see several at once.            |
| **In each space** | Its own pages next to the spaces: Code, Sessions (filter by state, branch or words), Git, Terminals side by side, pull requests, skills and usage. Saved tasks start a session with a prompt you use often. A budget of tokens warns you at 80% and at 100%.                                  |
| **Pull requests** | Read, review with AI in a separate copy, comment on any line, approve and merge. Only you approve and merge.                                                                                                                                                                                  |
| **Skills**        | The subagents, skills, rules and instructions of each space and the shared ones. Create new ones for Claude and Codex.                                                                                                                                                                        |
| **Usage**         | Tokens, sessions and models by day and space, with recommendations.                                                                                                                                                                                                                           |
| **Terminals**     | Like a native terminal: UTF-8 everywhere, find with `Cmd+F`, clear with `Cmd+K`, right click to copy and paste, links that open, and copies from programs through OSC 52.                                                                                                                     |
| **Awake**         | One click keeps the screen on while agents work, so the computer does not lock.                                                                                                                                                                                                               |
| **Updates**       | New versions come from GitHub releases. Install now, when you close the app, or later.                                                                                                                                                                                                        |
| **Menu bar**      | On macOS: File, Edit, View, Go, Window and Help. Go opens each page of the space; Help repeats the tour or the first setup.                                                                                                                                                                   |

![A tour: Home, a space with its tasks, a new branch for the AI, the changes, asking the AI about a diff, the budget and the menu of a space](docs/images/demo.gif)

![First run: choose the theme with a preview of the window](docs/images/welcome.png)

![Home: activity of each space, sessions to continue and recommendations](docs/images/home.png)

![The sessions of one space, filtered by state and branch](docs/images/sessions.png)

![Usage: tokens by day, space and tool](docs/images/usage.png)

## Shortcuts

On macOS use `Cmd`.

| Keys           | Action              | Keys           | Action      |
| -------------- | ------------------- | -------------- | ----------- |
| `Ctrl+O`       | Spaces              | `Ctrl+Shift+N` | New session |
| `Ctrl+P`       | Files               | `Ctrl+Shift+P` | Commands    |
| `Ctrl+Shift+F` | Search in the space | `Ctrl+Shift+G` | Changes     |
| `Ctrl+J`       | Terminal            | `Ctrl+B`       | Side bar    |
| `Ctrl+\`       | Divide to the right | `Ctrl+Shift+\` | Divide down |
| `Ctrl+Tab`     | Next tab            | `Ctrl+W`       | Close tab   |
| `Ctrl+S`       | Save                | `Ctrl+,`       | Settings    |

## Your data

There is no server, no account and no telemetry. The app connects to GitHub to look for new versions, which you can turn off in Settings, and for pull requests if you add a token. Each AI tool connects by itself, with the account you already use.

- Sessions and usage are read from `~/.claude/projects` and `~/.codex/sessions`.
- Spaces and settings are in the data folder of the app. The system encrypts the GitHub token, and the app never reads the credentials of git.
- A pasted picture is saved in a private temporary folder, outside your spaces, so the AI can read it.
- A local log keeps errors, slow actions and the names of the buttons you click. It never holds tokens or your messages.

More in [Security](SECURITY.md).

## Documentation

- [Product](docs/product.md): what it is, for whom and what stays out.
- [Architecture](docs/architecture.md): how the parts work and how to add a command, an AI or a language.
- [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md)

## Author

Created by [Andrés Londoño](https://github.com/andreslon).

## License

[Apache-2.0](LICENSE). The app includes the work of others: `bun run build` writes their licenses in `apps/studio/dist/licenses.txt`. File icons by [Catppuccin](https://github.com/catppuccin/vscode-icons). The names and logos of the AI tools belong to their owners. CodePilot is not affiliated with them.
