---
name: screenshots
description: Update the pictures in docs/images that the README shows, with made-up spaces and sessions. Use after a change to the interface that shows in those pictures, or when asked to refresh the screenshots.
disable-model-invocation: true
---

# Screenshots

`apps/studio/scripts/screenshots.mjs` opens the app with a made-up profile, made-up spaces and a stand-in for Claude Code, and saves `docs/images/*.png`.

1. In `apps/studio`: `bun run build`, then `bun scripts/screenshots.mjs`.
2. Look at every new picture before keeping it. None may show a real user name, host name, path of the person, token or private repository. The terminal prompt shows the user and the host: the script opens the terminal only after the shots that would show it.
3. If a picture changed in meaning, update the text that describes it in `README.md` and `README.es.md`.
4. Commit the pictures with the change they show, or as `docs: update the screenshots`.
