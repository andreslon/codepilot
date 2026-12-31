---
name: audit
description: Audit CodePilot Studio for security, dependencies, performance and quality before a release or on request. Use when asked for an audit, a security review of the whole project, or a quality check.
disable-model-invocation: true
---

# Audit

1. **Checks**: `bun run verify` and `bun audit --prod`. Report each result.
2. **Security**: run the `security-reviewer` agent over `src/main`, `src/preload`, `src/shared` and the renderers of untrusted text. Compare with `docs/security-controls.md`; update that file if a control changed.
3. **Dependencies**: list outdated packages (`bun outdated`), licenses that do not fit Apache-2.0, and packages nothing imports.
4. **Performance**: run the `performance-reviewer` agent over the services and the pages that list spaces, sessions and files.
5. **Accessibility**: run the `accessibility-reviewer` agent over the pages changed since the last release (`git diff v<last>...HEAD --stat`).
6. **Languages**: run the `translator` agent over the keys changed since the last release.
7. Write the findings as a list ordered by severity, each with `path:line`, the risk and the fix. Fix what is clear; ask before changes that alter behaviour.
