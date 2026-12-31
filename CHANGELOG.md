# Changelog

All notable changes to this project are documented here. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [SemVer](https://semver.org/).

## [Unreleased]

## [0.2.9] - 2026-12-31

### Changed

- The README shows a short GIF of the app, and the pictures show tasks and budgets of a space.

## [0.2.8] - 2026-12-31

### Added

- A new pull request can have its title and description written by the AI of the space, from the commits and the changes of the branch. It fills the pull request template of the repository when there is one.
- Home and the Dock show how many sessions wait for you, across every space.
- Each space shows when the GitHub checks of its branch failed, with a red dot, or are running. Passing checks stay quiet.
- Spaces keep tasks: saved prompts such as "fix the lint" that open a new session from the space menu, the Sessions page or the commands.
- Spaces can be dragged to another place in the bar, and hidden from it without being removed. Hidden spaces stay one click away.
- A space can have a budget of output tokens for the day or the last 7 days. You get a warning at 80% and at 100%, and its Usage page shows how much is left.
- A session can start in its own branch, in a copy of the repository, so the AI does not touch your files. Git shows that branch next to the others, to commit, open a pull request, or take its folder away while the branch stays.
- From the diff of a file, Ask the AI sends what should change, with the selected lines, to the AI open in that repository, or starts one with it.
- The language is easier to find: View > Language in the menu bar, the commands, and Settings, which says which language the computer uses.
- Terminals find text with Cmd+F, clear with Cmd+K and select all with Cmd+A. Right click copies, pastes, finds and clears. Plain URLs open in the browser, and programs can copy with OSC 52, also over SSH.

### Fixed

- Text copied from a program in a terminal, such as a table from Claude Code, no longer turns into odd characters when the app opens from the Finder or the Dock.
- Tables and emoji in terminals keep their lines and widths.

## [0.2.7] - 2026-12-29

### Added

- The first run has four steps: the theme, with a live preview of the window; the AI and the language; the first spaces, from folders you choose or where you already worked with an AI; and an optional GitHub token, with what it is for.

- The spaces sit on the left edge, as workspaces in a chat app: a tile with the initials and a short name, a green dot when one is in use and orange when it waits for you, and + to add one. Right click starts a session, edits or removes it.
- Each space has its own bar: Code, Sessions, Git, Terminals, pull requests, skills and usage. Changing space keeps the page.
- Sessions of a space can be filtered by state, branch and words. Git shows the changes next to the full history. Terminals shows every shell and AI of the space side by side.
- On macOS, the menu bar has File, Edit, View, Go, Window and Help, in the language of the app. Go opens every page of the space, and Help repeats the tour or the first setup.
- A button in the commit box writes the message with the AI of the space. It reads the staged changes, or all of them, and follows the instructions, commit skill and recent commits of the repository.
- A space can be removed from its page or its list, and the list shows which ones have terminals running.
- A clone shows how far it is and can be stopped. The new space takes the name of the repository.
- A Terminal button in the top bar opens one in the space.

### Fixed

- The button that writes the commit message sits inside the box, and the box keeps its margins.

### Changed

- Home, Agents, Usage, Awake and Settings are in the first bar, about every space. The app opens at Home.
- Opening a session continues it, and writing to a session that is not running continues it, without a button or a question.

## [0.2.6] - 2026-12-28

### Fixed

- Resuming a session from the conversation sends the message. Before, it waited for a second Enter.
- Pictures paste into AI tools in terminals, which show them as [Image #1]. On macOS, Ctrl+V reaches the tool again.
- The notice of a new version looks like the other notices.

### Changed

- Links open in the browser without asking.

## [0.2.5] - 2026-12-28

### Fixed

- A message sent from the conversation is no longer lost: Enter waits until the AI tool has taken the paste.
- On macOS, Cmd+Backspace, Option+Backspace and Cmd or Option with the arrows edit the line in terminals.

### Changed

- The release lists the installer for each system, and no longer carries files that macOS never reads.

## [0.2.4] - 2026-12-28

### Added

- The app looks for new versions in the GitHub releases. Windows and the AppImage install them now, when the app closes, or later. macOS and the `.deb` offer the installer. Settings can make it automatic or turn it off.
- Pictures pasted in the message of a session reach the AI: they are saved in a private temporary folder and the message gets their path.
- `scripts/screenshots.mjs` takes the pictures of the documentation with made-up spaces and sessions.

### Changed

- Projects are now called Spaces, and the page of running sessions is called Agents, with a robot icon.
- The pictures of the README show the current interface.

### Fixed

- The icons of switches, small buttons and badges have their own size. Before, they were cut.

## [0.2.3] - 2026-12-28

### Added

- A button over Settings keeps the screen on, so the computer does not lock while the AI works. The system does it: nothing moves the mouse and no permission is needed.
- Each release publishes the installers of macOS, Windows and Linux on GitHub.

### Changed

- Search a folder is gone: Open folder already chooses several folders.
- The macOS installers name their arch, and the window of the DMG is centered, without the hidden files over the app.

### Fixed

- Clone a repository asks for the folder after the address. Before, it refused every address.
- The app for Apple silicon no longer carries an Intel binary, which made macOS warn that it was an Intel app.

### Security

- In the copy of a pull request, git runs no hook and no fsmonitor, also when committing or switching.
- Reads of git turn off every transport, so a missing object is never downloaded with the ssh program that a repository names.
- A GitHub name of only dots is refused, so the token cannot reach another address of the API.
- A link whose text names another address asks first and shows the real one.

## [0.2.2] - 2026-12-28

### Fixed

- Files dropped on a session go to its message, in the conversation and in the terminal, from the tree or from the system. Before, they opened a tab or the form of a new project. Terminals take the path too.

## [0.2.1] - 2026-12-28

### Changed

- Folders and workspace files are chosen in the dialog of the system, in place of the one of the app.

### Fixed

- On Windows, the installer replaces the version that was installed, in the same place, in place of adding another one.
- On macOS and Linux, a workspace file can no longer add a local folder in place of a network one.
- The app no longer freezes with files made to be slow: skills, themes, workspaces, sessions and reviews.

### Security

- A repository whose filters cannot all be turned off is not read. Before, looking at one could run a program.
- A repository, a link or a session cannot make Windows sign in to a folder of another computer.
- Rules and agents that link outside the project are not listed.
- Approving stops when the pull request has commits that you did not see.
- Pasting in a terminal drops control characters, which could run what followed them.
- Pull requests show hidden characters and mark the files that have them.
- The log no longer keeps text from the screen.

## [0.2.0] - 2026-12-28

### Added

- Desktop app for every project in one window: editor, terminals, AI sessions, git, pull requests, agents and skills, and usage. English and Spanish.
- Project list with search and a switcher (`Ctrl+O`), made for hundreds of projects.
- New file tree: an icon for each kind of file and folder, git marks that reach the folders, ignored files dimmed, folders with a single folder joined in one line, names edited in place, keyboard, and drag to move a file or to mention it in a session.
- Panels change their size by dragging the line between them, with limits. Double click goes back to the usual size. The window opens where it was.
- The center can be divided: drag a tab, a file or a session to an edge to see several at once, side by side or one above the other. `Ctrl+\` divides to the right and `Ctrl+Shift+\` down.
- Pull requests page by repository, with search and filters. It shows what is assigned to you or waits for your review in any repository, also through a team.
- Several GitHub tokens for one account: a fine-grained token works for one owner only. The page says which repositories no token can see, and how to fix it.
- The wheel button closes tabs and terminals.
- Color themes: nine of our own, light and dark, and the ones of your VS Code. The list shows each one as you move. It can follow the system.
- Add skills from a folder, remove agents, skills and rules to the trash, and search among them.
- A rejected GitHub token can be replaced or removed from the same page.
- Every view shows the shape of what is loading, and buttons show that they are working.
- Pull requests open inside the app, also from repositories that are not in a project. The review of the AI becomes a comment with one click, and you choose how to merge.
- Comments on the lines of a pull request: write them, answer the ones of others, and publish them one by one or together with your approval. The review of the AI can go to its lines, for you to read and correct first. What you write is kept until you publish it.
- The project uses Bun to install, test, lint, check and format. Node, npm, Vitest, ESLint, Prettier and TypeScript are not needed.
- `bun run dist` leaves the installers in `installers/`. A workflow started by hand builds the macOS one.
- New controls from affectUI in every page, with the colors of each theme. In a conversation, tool calls are cards, and calls in a row fold into one line.
- Animations in the welcome and in empty views. They respect the reduced motion of the system.
- The top bar shows the project you chose, or all of them, and adds a new one. The choice stays when you change pages: home, parallel sessions, pull requests, skills and usage show only that project. Projects in the menu goes back to it.
- Every dialog, tip, form error and folder picker is part of the app. Nothing opens a window of the system.
- A project can be a folder that holds repositories: its pull requests, changes, history and branches appear for each one.
- Replace text in one file or in all the results of a search.
- Put changes away and bring them back (`git stash`).
- The AI does not sign commits, pull requests or comments. Settings can allow it.
- A guided tour of the app, the list of shortcuts (`F1`), and long lines that wrap in the editor.
- Clone a repository, and create a pull request from the changes panel.
- Columns to choose in Parallel, a menu in tabs, and shortcuts in an empty project.
- Log file with errors, slow actions and clicks without effect (Settings > Problems).

### Fixed

- With several files on screen, `Ctrl+S` saves the one in use and not the last one that was opened.
- Claude Code installed with npm on Windows no longer signs when signatures are off.
- A locked keychain no longer deletes the saved GitHub tokens.
- Terminals open on macOS: `node-pty` came without permission to run its helper.
- Text written while a message, a commit or a reply is being sent is not lost.
- Git waits for long hooks, and half a copy of a pull request is never used.
- The window opens faster, long conversations do not slow down typing, and reading the skills does not scan every project.
- Sessions outside a project did nothing when opened: the app now offers to add their folder.
- Search was empty without projects, and messages covered the buttons below them.
- TypeScript files showed false errors in red.
- An open file stayed on its old name after renaming it.
- Files that are not UTF-8 were damaged when saved: now they open as read only. The mark at the start of a file is kept.
- Two quick saves could report a change from outside, and the layout was sometimes not kept.
- Codex sessions appeared twice while they were open.
- Files of a repository that starts above the project had no git marks and did not open from a difference.
- Closed files stayed in memory. Removing a project left its terminals running.
- Messages were hidden behind an open dialog, and a second question left the first one without an answer.
- Merging a pull request deleted the comment you were writing.
- Quitting asks once, about unsaved files and running sessions.
- On macOS the shortcuts use only Cmd, so Ctrl reaches the terminal.

### Security

- Git actions refuse a repository whose configuration moves its root to another folder. Before, discarding could delete files outside the project.
- Search does not follow links, and a hostile pull request cannot freeze the window with comments that never close.
- A program called `git.exe` in a repository could run on Windows when its project was added. Programs are no longer taken from the current folder.
- The configuration of a repository could run its filters, or fetch from another place, when the app only read it.
- Approve, merge and review use the commit on the screen, so a later push is never approved by accident. Large pull requests say how many files are missing.
- Copies of pull requests run no hooks, and each commit has its own folder.
- Pasted text cannot send keys to a terminal. Slow expressions and hostile Markdown no longer stop the app.
- Links to missing places outside a project are refused, and workspace files cannot open network folders.
- Electron 45, and new versions of every package with a known vulnerability in the app.

### Removed

- **Breaking:** the self-hosted web app, its API, worker, command line tool, first desktop app, Docker files and scripts. The desktop app replaces them.
