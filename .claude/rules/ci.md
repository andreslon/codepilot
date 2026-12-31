---
paths:
  - '.github/**'
  - 'apps/studio/electron-builder.yml'
  - 'apps/studio/scripts/**'
---

# CI, installers and releases

- Actions are pinned to a full commit SHA with the version in a comment, as `ci.yml` does. Never a tag or a branch.
- Workflows start with `permissions: contents: read` and widen only the job that needs more.
- `actions/checkout` uses `persist-credentials: false`.
- No secret is printed, and no step runs code from a pull request of a fork with write permissions.
- `ci.yml` runs the same checks as `bun run verify`; keep them in step.
- The `Installers` workflow builds on a tag `v*` and checks that the tag matches the version. Releases follow the `/release` skill.
- `scripts/prebuilds.mjs` keeps only the `node-pty` binaries of each build; a new native module needs the same care.
