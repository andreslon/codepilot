---
paths:
  - '**/package.json'
  - 'bun.lock'
---

# Dependencies

- Add a dependency only when it saves real work or risk, and say why in the pull request. Prefer what Node, Electron, the browser or an existing package already give.
- Its license must fit Apache-2.0: MIT, BSD, ISC, Apache-2.0 are fine; GPL and AGPL are not.
- Check it is maintained, small, and has no install scripts unless it needs them. Native modules cost a build on every system; `node-pty` is the only one.
- Packages used only to build go in `devDependencies`. Electron is pinned to an exact version.
- Install with `bun add` so `bun.lock` changes with it. CI runs `bun ci` and `bun audit --prod`, which fail on a known vulnerability.
- Dependabot opens weekly updates; read the changelog of a major version before merging it.
