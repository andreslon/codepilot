---
name: fix-bug
description: Fix a bug in CodePilot Studio the way the project requires, from reproduction to a test that fails without the fix. Use when the person reports something broken.
---

# Fix a bug

1. **Reproduce.** Find the exact steps. Read `~/Library/Application Support/CodePilot Studio/logs/studio.log` (or the data folder of the system) for errors and the commands around them. Never guess the cause from the symptom.
2. **Find the cause.** Trace from the symptom to the first place where the state is wrong. Write the cause in one sentence before changing code.
3. **Write a test that fails** for that cause, next to the source, deterministic (temporary folders, no network, no real AI).
4. **Fix at the narrowest layer** that owns the problem. Do not hide it in the interface when the main process is wrong.
5. **Check around it**: other callers of what you changed, Windows paths, no git, no GitHub, many spaces.
6. Run `/verify`. For interface bugs, reproduce in the app again with a test profile (`CODEPILOT_PROFILE`), never by closing the app the person is using.
7. A line in `CHANGELOG.md` under `Fixed`, written for the person who saw the bug, and a commit `fix(<scope>): ...` whose body says the cause.
