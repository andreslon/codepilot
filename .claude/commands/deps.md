---
description: Check the dependencies for known vulnerabilities and updates
allowed-tools: Bash(bun audit:*), Bash(bun outdated:*), Bash(bun run verify:*)
---

Run `bun audit --prod` and `bun outdated` from the root of the repository and summarize:

- Known vulnerabilities in packages of the app, with their fix version.
- Outdated packages, separating patch and minor updates from major ones.

`bun audit` can report packages used only to build the installers (`electron-builder`); say so instead of counting them as risks of the app, as `docs/security-controls.md` explains. Do not change dependencies without asking.
