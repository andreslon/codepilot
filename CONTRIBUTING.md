# Contributing

Thank you for helping. Questions, ideas and small fixes are welcome. For a large change, open an issue first so we agree on it before you write code.

## Set up

You need [Bun](https://bun.com) 1.5 or later and git 2.31 or later. `node-pty` has ready-made binaries for Windows and macOS. On Linux it is compiled, so install Python, `make` and a C++ compiler.

```bash
bun install
bun run dev
```

To avoid touching your real settings, use another profile:

```bash
CODEPILOT_PROFILE=/tmp/codepilot bun run dev                      # macOS and Linux
$env:CODEPILOT_PROFILE="$env:TEMP\codepilot"; bun run dev         # PowerShell
```

[Architecture](docs/architecture.md) explains the code and the common changes.

## Send a change

1. Branch from `main`: `feat/<name>`, `fix/<name>` or `chore/<name>`.
2. Follow the [conventions](docs/conventions.md).
3. Run `bun run verify`. CI runs the same.
4. Add a line to `CHANGELOG.md` under `Unreleased`.
5. In the pull request say what changed, why and how you tested it. For interface changes add pictures in English and Spanish.

Commits follow [Conventional Commits](https://www.conventionalcommits.org), in English.

Report security problems as [SECURITY.md](SECURITY.md) says, never in a public issue. Contributions are licensed under [Apache-2.0](LICENSE). Everyone follows the [code of conduct](CODE_OF_CONDUCT.md).
