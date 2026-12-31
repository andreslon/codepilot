---
name: new-setting
description: Add a setting to CodePilot Studio, stored in studio.json and changed in Settings. Use when a behaviour should be configurable by the person.
---

# New setting

1. Add the field to `SettingsSchema` in `src/shared/contract.ts`, and its default to `DEFAULTS` in `src/main/store.ts`. Old `studio.json` files must keep loading.
2. If the main process reacts to it, handle it in `settings.set` (`src/main/commands/app.ts`), as `language` rebuilds the menu.
3. Add the control to `renderer/pages/Settings.tsx`, in the section where people would look, with an icon, a title and a short hint. Use `Segmented` from `parts/ui.tsx`, or `Switch` and `Select` from `affect/`.
4. Read it with `useApp((s) => s.settings.<name>)` and change it with `saveSettings`.
5. Texts in `en.json` and `es.json`; a line in `CHANGELOG.md`.
