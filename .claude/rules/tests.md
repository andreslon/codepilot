---
paths:
  - '**/*.test.ts'
---

# Tests

- `bun:test`, next to the source. `bun test <file>` runs one.
- Deterministic: temporary folders from `mkdtempSync(join(tmpdir(), ...))`, removed after. No network, no real AI, no real GitHub: stub `fetch` as `github.test.ts` does.
- Fake secrets only, such as `ghp_test_000`.
- A bug fix comes with a test that fails without the fix.
- Name tests by what the person gets, as the others do: "keeps the tasks of a space when a change does not send them".
