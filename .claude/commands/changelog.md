---
description: Add the line of the current change to CHANGELOG.md
argument-hint: '[what changed, optional]'
---

Read `git diff` and `git diff --staged` (or `$ARGUMENTS` when given) and add one line to `CHANGELOG.md` under `## [Unreleased]`, in `### Added`, `### Changed` or `### Fixed`. Create the heading if it is missing.

Write for the person who uses the app, not for the code: what they can do now, or what no longer goes wrong. One sentence or two, in English, in the style of the lines already there. Do not repeat a line that already says the same.
