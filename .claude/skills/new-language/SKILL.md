---
name: new-language
description: Add a new interface language to CodePilot Studio, besides English and Spanish. Use when asked to translate the app or add a language.
---

# New language

1. Copy `apps/studio/src/renderer/i18n/en.json` to `<code>.json` and translate every value. Keep keys, `{{values}}` and `_one` / `_other` plurals as they are. Keep GitHub words people know: pull request, merge, commit.
2. Register it in `renderer/i18n/index.ts` (`resources`).
3. Add the code to `language` in `SettingsSchema` (`src/shared/contract.ts`) and to the `'app.info'` output type.
4. Add it to `TEXT` in `src/main/main.ts` and to the choice of the system language there.
5. Add it to `LanguagePicker` (`renderer/pages/Welcome.tsx`), the Language submenu in `main/menu.ts` with its `MenuAction`, `runMenu` in `renderer/shortcuts.ts`, and the commands in `parts/Palette.tsx`.
6. Extend `i18n.test.ts` so the new file must have the same keys.
7. Open the app in the language and check that every view fits.
