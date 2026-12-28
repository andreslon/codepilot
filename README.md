# CodePilot

**An agentic development environment (ADE).** One window for every project and every AI: code, AI sessions, git, pull requests, skills and usage.

An IDE puts the editor at the center. An ADE puts the AI agents there: you start, follow and review their sessions across all your projects, and the editor, the terminal and git are at hand to check and finish their work.

Windows, macOS and Linux. English and Spanish. Free and open source. [Leer en español](README.es.md).

![A file and an AI session side by side, with the changes of the branch](docs/images/workbench.png)

> CodePilot is young (0.2). It is tested by hand on Windows and macOS. Linux installers are built on every release, but nobody has tested them by hand yet: reports are welcome.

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

`bun run dist` creates an installer for your system in `installers/`. A tag like `v0.2.3` makes the `Installers` workflow build the ones of macOS, Windows and Linux and publish them in a GitHub release. They are not signed, so the system warns you the first time.

## What you can do

|                   |                                                                                                                                               |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| **Projects**      | One or several folders each, with or without git. Made for hundreds: search, recent first, `Ctrl+O` to switch. Opens `.code-workspace` files. |
| **AI sessions**   | As chat or terminal. Finds the sessions you already have and continues them (Claude and Codex). Shows which ones wait for you.                |
| **Code**          | Editor, search, terminals, changes, history and branches. Drag a tab, a file or a session to an edge to see several at once.                  |
| **Pull requests** | Read, review with AI in a separate copy, comment on any line, approve and merge. Only you approve and merge.                                  |
| **Skills**        | The agents, skills, rules and instructions of each project and the shared ones. Create new ones for Claude and Codex.                         |
| **Usage**         | Tokens, sessions and models by day and project, with recommendations.                                                                         |

![Home: activity of each project, sessions to continue and recommendations](docs/images/home.png)

![Usage: tokens by day, project and tool](docs/images/usage.png)

## Shortcuts

On macOS use `Cmd`.

| Keys           | Action                | Keys           | Action      |
| -------------- | --------------------- | -------------- | ----------- |
| `Ctrl+O`       | Projects              | `Ctrl+Shift+N` | New session |
| `Ctrl+P`       | Files                 | `Ctrl+Shift+P` | Commands    |
| `Ctrl+Shift+F` | Search in the project | `Ctrl+Shift+G` | Changes     |
| `Ctrl+J`       | Terminal              | `Ctrl+B`       | Side bar    |
| `Ctrl+\`       | Divide to the right   | `Ctrl+Shift+\` | Divide down |
| `Ctrl+Tab`     | Next tab              | `Ctrl+W`       | Close tab   |
| `Ctrl+S`       | Save                  | `Ctrl+,`       | Settings    |

## Your data

There is no server, no account and no telemetry. The app connects to GitHub only if you add a token. Each AI tool connects by itself, with the account you already use.

- Sessions and usage are read from `~/.claude/projects` and `~/.codex/sessions`.
- Projects and settings are in the data folder of the app. The system encrypts the GitHub token, and the app never reads the credentials of git.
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
