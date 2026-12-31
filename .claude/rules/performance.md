---
paths:
  - 'apps/studio/src/**'
---

# Performance and scale

CodePilot is made for people with hundreds of spaces, thousands of sessions and large repositories. Every view and service must stay fast at that size.

## Main process

- Never block the event loop: use `node:fs/promises`, not the `*Sync` calls, on any path that runs while the app is open. `existsSync` for a single check is fine.
- Work over many items goes through `pool` (eight at a time by default): git, GitHub and the disk choke otherwise.
- Heavy parsing runs in a worker thread, as `usage/worker.ts` and `search-worker.ts` do. Session files are read only from where the last read stopped.
- Put a limit on everything that grows: lines of output (`max` in `read`), diffs (`LIMIT` in `git.ts`), file sizes (`read-head.ts`), results of a search, watched folders (30 in `watchers.ts`), history of a terminal.
- Push events only when something changed: `pushSessions` compares with the last list before sending.
- Long-running git writes have a timeout; network calls have `AbortSignal.timeout`.

## Interface

- Select the smallest piece of state: `useApp((s) => s.sessions.length)` re-renders less than `useApp((s) => s.sessions)`. Derive with `useMemo` when the work is more than a filter.
- Never create a new object or array inside a selector: it re-renders on every change of the store.
- Long lists show a limited number of rows, with search, recent first and "N more". Do not render thousands of rows.
- Terminals and Monaco editors live outside React and are reused; do not recreate them on re-render.
- Polling is a last resort. When needed, use a long interval (minutes), refresh on window focus, and clear timers in the cleanup of the effect.
- Throttle reactions to frequent events such as `sessions.changed` (see `renderer/state/budget.ts`).
- Keep payloads over the bridge small: send ids and summaries, read details on demand.

## Measuring

- The log (`logs/studio.log`) records the time of each command; slow ones show there first.
- When a change touches a hot path, try it with a profile of many spaces and a large repository before saying it is fast.
