---
paths:
  - 'apps/studio/src/renderer/**/*.tsx'
  - 'apps/studio/src/renderer/i18n/**'
  - 'apps/studio/src/main/menu.ts'
---

# English and Spanish

- The app starts in the language of the system and can change it in Settings, the first run and the menu. Both languages are always complete.
- Every visible text is a key: `t('group.key')`, also `aria-label`, `title`, `placeholder` and notices. Outside React use `i18n.t`.
- Add each key to `en.json` and `es.json` at the same place. `i18n.test.ts` fails when they differ.
- Values go in `{{name}}`; plurals use `_one` and `_other`. Never join translated pieces.
- Spanish is neutral Latin American, with "tú", short. Keep the words people see on GitHub: pull request, merge, commit, branch names.
- Spanish is 20 to 30% longer: check that buttons and tiles still fit.
- Edit the JSON with a script that keeps the order and `ensure_ascii=False`, or by hand; never reformat the whole file.
