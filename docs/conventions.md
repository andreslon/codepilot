# Conventions

What every change follows. CI checks what a machine can check.

## Code

- Strict TypeScript. No `any`: use `unknown` and narrow it, or a Zod schema.
- English for code, comments, logs, commits and docs.
- `bun fmt` formats, `bun lint` and `bun check` check. Their options are in `bunfig.toml`. Prefix unused variables with `_`.
- Small modules. In `src/main`, a command calls a service, and the service does the work.
- Comments explain why, not what.
- Add a dependency only with a reason in the pull request.
- Delete code that nothing uses.

## Tests

- `bun:test`, next to the source (`*.test.ts`). `bun test` runs everything.
- Tests are deterministic: temporary folders, no network, no real AI.
- A bug fix comes with a test that fails without the fix.
- After interface changes, open the app and check English, Spanish, a small window and a profile without spaces. When the change shows in `docs/images`, run `bun scripts/screenshots.mjs` in `apps/studio` after `bun run build`.

## Git

- Conventional Commits: `<type>(<scope>): <imperative summary>`, up to 72 characters, in English. Scopes: `studio`, `ci`, `docs`.
- One logical change per commit. The body says why.
- Branch from `main`. Never force-push `main`.
- Never commit `.env` files or real tokens. In tests use fake values such as `ghp_test_000`.
- Update `CHANGELOG.md` under `Unreleased`.

## Interface

- Colors, sizes and radii come from the variables in `styles.css`.
- Icons: codicons for actions, plain and neutral, at the size of the box their component gives them. Files and folders use `FileIcon` (Catppuccin Icons). Titles, options and buttons carry an icon. Every icon-only button has a translated label.
- Panels next to each other have a `Sash` between them, with a minimum, a maximum and room left for the other side. Pages limit their width with `--wide`.
- The violet accent is for the main action, the selection and states.
- Every list has loading, empty and error states. An empty state says what to do next.
- Design each view for hundreds of spaces: search, recent first, limits. The interface says _space_, the code says _project_.
- Folders and files are chosen in the dialog of the system, with `fs.pick`. Every other dialog is ours: use `ask` and `notify`, never the ones of the system or the browser. `title` and `required` already have the look of the app.
- Text contrast is at least 4.5:1. Focus is visible, Escape closes dialogs, and `prefers-reduced-motion` is respected.
- The first bar on the left holds the spaces between the pages about all of them: Home, Agents, Usage, Awake and Settings. Open those with `goEverywhere`. The second bar appears only inside a space, with its own pages. Read the space with `useScope`; never add another project selector to a page.
- Buttons, fields, selects, switches, badges and tool cards come from `renderer/affect` (affectUI, MIT, copied from commit `7d3bca6`), through `parts/ui.tsx` when it has a wrapper. Their colors are the `--aui-*` variables at the end of `styles.css`.
- Animations are Lottie, written in `motion.ts` and played with `Motion`. Use them for empty views and the welcome, never next to work in progress. Only `lottie_light`: the full player needs `eval`.

## Languages

- Every visible text uses a key: `t('home.recent')`. This includes `aria-label`, `title`, `placeholder` and notices.
- `apps/studio/src/renderer/i18n/en.json` and `es.json` have the same keys. A test checks it.
- Use `{{name}}` for values and `_one` / `_other` for plurals. Never join translated fragments.
- Dates and numbers use `Intl` with the active language.
- Spanish: neutral Latin American, "tú", short. Keep the terms people see on GitHub, such as pull request, merge and commit.
- Spanish is 20 to 30% longer. Check that it fits.

## Security

- Validate every command in `INPUTS` (`src/shared/contract.ts`). Check paths with `inside` or `editable` before touching the disk.
- Only the commands that add things look outside the projects, after the person chooses a folder: `projects.inspect`, `projects.clone`, `projects.importWorkspace` and `kit.add`. `fs.paste` only writes a new file with a random name in its own temporary folder. Do not add others without a reason.
- Keep `contextIsolation`, the sandbox and the strict content security policy. No inline scripts.
- Encrypt tokens with the system. Never send them to the interface, log them or read them from git credentials.
- Run git and AI tools with an argument list, never with a shell string built from input.
- Read git only through `read` in `src/main/git.ts`: it turns off what a repository can run. Find programs with `which`, never in the current folder.
- What approves or merges carries the `sha` that the person saw.
- Treat pull requests, sessions and Markdown as untrusted: escape them, and open only `http(s)` links, outside the app.
- Nothing is imported, pushed, approved or merged without a click.
