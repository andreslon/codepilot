---
name: new-ai-tool
description: Add support for another AI coding tool (a CLI such as Claude Code, Codex, Gemini, Copilot or OpenCode) to CodePilot Studio. Use when asked to support a new AI agent or CLI.
---

# New AI tool

CodePilot runs each AI tool as it is, in a terminal, with the person's own account. It never calls an AI API itself.

1. **Id**: add it to `AI_IDS` in `src/shared/contract.ts`.
2. **Tool** (`src/main/ai.ts`): add its entry to `TOOLS` with
   - its name and the program to find with `which`;
   - how to start it, resume a session and pass a first prompt, as an argument list;
   - `print(prompt, script)`: how to ask it for one answer without a terminal, preferring the prompt on standard input so `cmd.exe` never reads it.
3. **Mark**: its icon in `AiMark` (`renderer/parts/ui.tsx`).
4. **Usage** (optional): a line parser in `src/main/usage/parse.ts` if the tool writes session files; unknown lines must be ignored.
5. **Docs**: the list of tools in `README.md` and `README.es.md`.
6. **Tests**: how it starts and resumes, next to the cases of `launch` in `src/main/services.test.ts`, with no real tool installed.
7. Try it for real: start a session, resume it, and generate a commit message with it.
