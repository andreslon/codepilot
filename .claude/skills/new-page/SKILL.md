---
name: new-page
description: Add a page to CodePilot Studio, either about every space (first bar) or of one space (second bar), with its navigation, menu item, tour step and texts. Use when a feature needs its own view.
---

# New page

First decide: is it about every space (Home, Agents, Usage) or about the space chosen on the left (Sessions, Git, Terminals)? The first bar is global; the second appears only inside a space. Never add a project selector to a page: read the space with `useScope()`.

1. **Type**: add the key to `Page` in `renderer/state/store.ts`.
2. **View**: create `renderer/pages/<Name>.tsx`. Use `card scr page` (or `page narrow`), an `h1` with `About`, and loading, empty and error states.
3. **Register** in `renderer/App.tsx`:
   - `VIEWS`: map the key to the component.
   - Global page: add `[key, icon, 'nav.<key>']` to `GLOBAL`; it opens with `goEverywhere(key)`.
   - Space page: add it to `OWN` and `IN_SPACE`, and to `KEEP` in `state/navigation.ts` and `SAME` in `parts/SpaceBar.tsx`, so changing space keeps the page.
4. **Menu bar** (`main/menu.ts`): an item in Go, a new `MenuAction` in the contract, and its handler in `runMenu` (`renderer/shortcuts.ts`).
5. **Commands palette** (`parts/Palette.tsx`): an entry when people will look for it by name.
6. **Tour** (`parts/Tour.tsx`): a step that lights the new button, with its title and text.
7. **Texts**: `nav.<key>`, `short.<key>` (fits under the icon, about 8 characters), `system.menu.<key>`, the tour texts, and every text of the page, in `en.json` and `es.json`.
8. Run `bun run verify`, then open the app with a test profile and check the page in English and Spanish, in a small window, and with no spaces.
