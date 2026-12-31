@AGENTS.md

@docs/conventions.md

## For Claude Code

`.claude/` holds what Claude Code needs to work on this repository with the quality an open source project requires.

**Rules** (`.claude/rules/`) load with the files they cover:

| Rule                 | Covers                                                                |
| -------------------- | --------------------------------------------------------------------- |
| `architecture.md`    | Layers, the direction of dependencies, where new code goes (always)   |
| `security.md`        | Threats from repositories, pull requests and text, and their controls |
| `performance.md`     | Hundreds of spaces: limits, `pool`, workers, selectors, polling       |
| `maintainability.md` | Names, small modules, one way to do each thing, flexibility           |
| `main-process.md`    | Commands, services, errors, events and the store                      |
| `renderer.md`        | State, navigation, components, dialogs, styles                        |
| `accessibility.md`   | Keyboard, labels, contrast, motion, states                            |
| `languages.md`       | English and Spanish, keys, plurals, length                            |
| `styles.md`          | Theme variables and CSS                                               |
| `tests.md`           | Deterministic tests next to the source                                |
| `dependencies.md`    | When to add a package, licenses, audit                                |
| `ci.md`              | Workflows, pinned actions, installers                                 |
| `docs.md`            | How to write docs, README in both languages, changelog                |

**Skills**: `/new-command`, `/new-page`, `/new-setting`, `/new-ai-tool`, `/new-language`, `/fix-bug`, `/release`, `/screenshots`, `/audit`.

**Commands**: `/verify` runs every check, `/review` runs every review agent on the change, `/deps` checks dependencies (the `/audit` skill is the full audit), `/changelog` adds the line of the change.

**Agents**: `architect` plans a feature, `reviewer` checks bugs and conventions, `security-reviewer`, `performance-reviewer`, `accessibility-reviewer`, `translator` and `test-writer`.

**Hooks**: files are formatted after each edit.

## Working rules

- Plan features that touch several layers with the `architect` agent first.
- Run `/verify` before saying a change is done, and `/review` before committing a feature.
- After a change to the interface, try it in the app with a test profile (`CODEPILOT_PROFILE=/tmp/codepilot bun run dev`) in English and in Spanish. Never close, kill or replace an installed CodePilot that may be running this session.
