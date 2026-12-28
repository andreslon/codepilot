# Security controls

What the project does for each risk of the OWASP Top 10 (2021), where to find it, and what a company still has to do to use it under SOC 2.

## OWASP Top 10

| Risk                            | In CodePilot                                                                                                                                                                                                                                                                                                             | Where                                               |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| A01 Broken access control       | Every path must be inside a project, after following links. The root of a project cannot be moved or deleted. One window, one origin, and the channel rejects others.                                                                                                                                                    | `paths.ts`, `commands/guard.ts`, `main.ts`          |
| A02 Cryptographic failures      | The keychain of the system encrypts the GitHub token. Without one, the token stays in memory. GitHub is reached only by HTTPS.                                                                                                                                                                                           | `account.ts`, `github.ts`                           |
| A03 Injection                   | Programs receive a list of arguments, never a line of shell. Zod validates each input. Markdown becomes elements, never HTML. Pasted text loses its control characters, also in the terminal. A pasted picture must be PNG, JPEG, GIF or WebP, up to 10 MB, and gets a random name in a folder only the person can read. | `run.ts`, `contract.ts`, `Markdown.tsx`, `paste.ts` |
| A04 Insecure design             | Content from others is untrusted. Reads of git never run its programs, and a repository that cannot be checked is not read. An approval stops when there are newer commits. Searches have a time limit, and files of others a size limit.                                                                                | `git.ts`, `github.ts`, `search.ts`                  |
| A05 Security misconfiguration   | Sandbox, context isolation, strict content security policy, no permissions for the page, and Electron fuses that close the debug options.                                                                                                                                                                                | `main.ts`, `electron-builder.yml`                   |
| A06 Vulnerable components       | Dependabot every week. CI fails when a package of the app, or Electron, has a known vulnerability.                                                                                                                                                                                                                       | `dependabot.yml`, `ci.yml`                          |
| A07 Authentication failures     | The app has no accounts. It uses a GitHub token that the person creates and can revoke, and never reads the credentials of git.                                                                                                                                                                                          | `account.ts`                                        |
| A08 Integrity failures          | Lock file, `bun ci`, and actions of CI fixed to a commit. On Windows and macOS, the app checks its own package when it starts. An update is installed only when its SHA-512 matches the one in the release. **Installers are not signed yet.**                                                                           | `bun.lock`, `ci.yml`                                |
| A09 Logging failures            | A local log keeps errors, slow actions and clicks, without tokens or the content of files. It is not sent anywhere.                                                                                                                                                                                                      | `log.ts`                                            |
| A10 Server-side request forgery | The main process only calls the GitHub API, and reads the public releases of CodePilot to find new versions. A workspace file, a link or the config of a repository cannot make it open a network folder.                                                                                                                | `github.ts`, `paths.ts`, `repo-config.ts`           |

Known limits:

- `bun audit` can report packages used only to build the installers (`electron-builder`). They are not in the app and only read files of this repository.
- The limits on paths protect from mistakes and from content of others. They do not hold back an interface that an attacker controls, because the interface can add a project and open a terminal. The content security policy is what keeps foreign code out of it.
- The copy of a pull request can bring its own `.claude` folder, with hooks. The AI tool decides whether to trust it, so read what it asks before accepting.
- Git 2.31 is the oldest that the app reads with. Reads also turn off every transport, so a missing object is never downloaded, whatever the version.
- In the copy of a pull request, git runs no hook and no fsmonitor, also when committing or switching: a relative `core.hooksPath`, as husky sets, would point to the hooks of the pull request.
- The `runAsNode` fuse stays on because `node-pty` needs it to close terminals on Windows.

## SOC 2

SOC 2 is a report about an **organization**: an auditor checks how it works during some months. Code cannot be "SOC 2 certified". This is what the project gives to that work, and what stays with the company.

| Criteria                          | The project gives                                                                                 | The company adds                                                                       |
| --------------------------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| CC6 Access                        | Local data only, encrypted token, paths limited to projects                                       | Accounts and roles in GitHub, disk encryption, short-lived tokens with few permissions |
| CC7 Operations and incidents      | Local log, private reports of vulnerabilities, dependency alerts                                  | Monitoring of the computers, an incident process, times to fix                         |
| CC8 Changes                       | Checks in every pull request, tests, changelog, conventional commits                              | Protected `main`, required reviews, a record of who approved                           |
| CC9 Suppliers                     | Licenses of every package, exact versions in the lock file                                        | Review of the AI and GitHub as suppliers, and their contracts                          |
| A1 Availability                   | Works without a connection. One JSON file to back up                                              | Backups of the computers                                                               |
| C1 and P Confidentiality, privacy | No telemetry. Nothing leaves the computer except calls to GitHub. AI tools follow their own terms | Rules about which code may be used with each AI                                        |

## Before a release

1. `bun run verify` and `bun audit --prod` pass.
2. Open the app with a profile without projects, and in both languages.
3. Build each installer on its own system, sign it, and publish its checksum.
4. Move `Unreleased` in the changelog to the new version.
