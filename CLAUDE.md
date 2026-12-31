@AGENTS.md

@docs/conventions.md

## For Claude Code

- Rules for each part of the code are in `.claude/rules/` and load when you open files there.
- Skills: `/release` makes a new version, `/new-command` adds a command end to end, `/screenshots` updates the pictures of the docs.
- Commands: `/verify` runs every check, `/changelog` adds the line for the current change.
- Agents: `reviewer` checks a change against the conventions, `security-reviewer` looks for what a hostile repository or pull request could do, `translator` checks the Spanish and English texts.
- After a change to the interface, open the app and look at it, in English and in Spanish, before saying it works.
