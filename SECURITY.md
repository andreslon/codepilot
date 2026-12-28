# Security policy

## Reporting a vulnerability

**Do not open a public issue.** Use "Report a vulnerability" (Security > Advisories) in this repository. Include the version, the steps to reproduce and the impact. Until 1.0, only the latest version on `main` receives fixes.

## What the app protects you from

A repository, a pull request or a session file can come from anyone. Opening one must not run its code.

- **Looking is safe.** Status, differences and history do not run the filters, hooks or monitors that a repository names, and programs are never taken from the folder of a project.
- **You act on what you saw.** Approve, merge and review carry the commit on the screen. If the pull request changed, approving and merging stop.
- **The interface has no access to Node.** It talks to the main process through one channel, and Zod validates every command.
- **Files stay inside your projects.** Links that lead outside are refused.
- **The system encrypts the GitHub token.** The interface never receives it, and it is not in the log.
- A strict content security policy blocks remote scripts. External links open in your browser.
- AI never approves, merges or pushes by itself.

## What it does not protect you from

- **Terminals and AI tools run with your user and your permissions**, as they do outside the app. Review what they ask to do.
- **What you ask git to do is normal git.** Commit, switch, pull and push run the hooks and filters of the repository. Do it only in repositories you trust.
- The session files of the AI tools are plain text on your disk. The app reads them and does not change them.
- The installers are not signed yet. Build from the source if you need to be sure.

[Security controls](docs/security-controls.md) lists each measure and where it is.
