---
description: Run every check that CI runs, and fix what fails
allowed-tools: Bash(bun check:*), Bash(bun lint:*), Bash(bun fmt:*), Bash(bun test:*), Bash(bun run verify:*)
---

Run `bun fmt`, then `bun check`, `bun lint` and `bun test` from the root of the repository.

For each failure, read the whole error (`bun lint 2>&1 | grep -A6 "error file"` shows the source), fix the cause in the code, and run the check again. Do not silence a rule or skip a test to make it pass. At the end, report each check with its result.
