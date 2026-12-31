---
name: screenshots
description: Update the pictures in docs/images that the README shows, with made-up spaces and sessions. Use after a change to the interface that shows in those pictures, or when asked to refresh the screenshots.
disable-model-invocation: true
---

# Screenshots

`apps/studio/scripts/screenshots.mjs` opens the app with a made-up profile, made-up spaces and a stand-in for Claude Code, saves `docs/images/*.png`, and records `docs/images/demo.gif`. The GIF needs Python 3 with Pillow; without it the script skips it.

1. In `apps/studio`: `bun run build`, then `bun scripts/screenshots.mjs`.
2. Look at every new picture before keeping it. None may show a real user name, host name, path of the person, token or private repository. The script gives terminals a shell with a plain `$` prompt, because the profile of the system shows the user and the host.
3. Look at a few frames of the GIF too. The pictures keep the scale of the screen: forcing a scale of 1 on a Retina screen draws the terminal at half size.
4. If a picture changed in meaning, update the text that describes it in `README.md` and `README.es.md`.
5. Commit the pictures with the change they show, or as `docs: update the screenshots`.
