# Side Quest

A Claude Code mod that hosts arcade games in a pane beside the chat, playable while Claude works. How it is built: [ARCHITECTURE.md](ARCHITECTURE.md).

## Rules

- Everything in this repo is written in English: code, comments, UI text, tests, docs.
- Commit messages and pull request titles follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`, `ci:`). release-please builds each version and the changelog from them.
- Never change by hand the `version` in `.claude-plugin/plugin.json`, `VERSION` in `hooks/version.ts` or `CHANGELOG.md`: release-please does.

## Running and checking

- Run: `claude --plugin-dir .` from this folder. Saving a file reloads the mod.
- `claude plugin validate . --profile directory` checks the manifests, hooks and types, and what the plugin directory requires.
- `claude plugin test .` runs `tests/*.test.ts(x)`.
- The editor and `tsc -p .` find the `claude-code` types only after the first `--plugin-dir` load, which writes `.claude-plugin/types/` (git-ignored).

## Conventions

- `hooks/register.tsx`: the `/side-quest` command (`immediate`, so it runs mid-turn; `/side-quest report` prints details for a bug report), the `ui.message` hook the game boards post to, and the `Pane` render hook.
- `hooks/games/index.ts`: the game registry. Each game is a folder, `hooks/games/<game>/`, with a `manifest.ts` holding its id (the folder's name), title, blurb and `isReady` (the `GameManifest` type in `hooks/games/types.ts`). The registry imports each manifest by hand: the hooks module cannot list folders.
- Every value kept in `$.state` is declared in `types/index.d.ts`. Bump an atom's `shape` tag when its value changes meaning.
- Give every `Button` a stable `key`. Tests find and press buttons by key and run on both `terminal` and `desktop`.
- A game that needs its own clock and keys draws its board in a `Client` surface module (like `hooks/games/snake/board.tsx`), with the rules as pure functions in a file of their own (`hooks/games/snake/rules.ts`). The board reaches the hooks module only by `surface.post`, heard as `ui.message`.
- A turn-based game draws in the hooks module, with no `Client`: its rules pure in a file of their own (`hooks/games/stack-dive/rules.ts`), each key one `update` of its atom. On the terminal its keys come through the `ui.key` hook; elsewhere they are Buttons with hotkeys, never both.
- A key's meaning on each screen lives in `playsKey` and `takeKey` (`hooks/register.tsx`), which `ui.key`, `prompt.edit` and Freedoom's catcher in the whole window (`hooks/games/doom/catcher.tsx`) all use. Keys the terminal reads at once skip `ui.key`, and a key whose hook answers after 50 ms goes on: both leave the pane for the prompt box, and are taken back while a game held the keys (`hooks/burst.ts`). A new game's terminal keys go in both.
- On the terminal a `Client` in a docked pane hears keys only after a click on it. So the pane passes the game's keys on: a `ui.key` hook that names its keys keeps them in an atom, and the board takes them from its props (`hooks/games/snake/keys.ts`).
- Only the terminal and desktop draw a `Client`; other surfaces get a short note instead.
- Freedoom (`hooks/games/doom/`) runs the Doom engine as WebAssembly and draws in a `Raster`, terminal only. Never edit `engine.wasm`, `freedoom1.wad.z`, `wad.ts` or `tests/fixtures/doom-stand-in.ts` by hand: `tools/doom/build.sh`, `wad.py` and `stand-in.sh` make them. `vendor/` holds other projects' code under their licenses; mark a change to it with `Side Quest` and the date, and list it in `vendor/README.md`.
- The look is a vector arcade cabinet's. `hooks/cabinet.ts` lays it out in tiers (S, M, L, XL by the pane's rows) as rows of colored segments, each as wide as the cabinet, drawn by `hooks/rows.tsx` and centered in a bigger pane; below 18×8 the pane shows `tooSmallRows` instead; `hooks/arcade.ts` holds the palette, spaced capitals and five-digit scores. The pane's ground is forced dark, so every `Text` sets a `color` from `ARCADE`; never rely on theme colors or `dimColor`, which can be dark on dark. Color a `Button` through a `Text` child. A blinking text swaps its color, never its words.

## Status

- Games: Snake, Stack Dive, Freedoom.
- Public on GitHub as `loiaconof/claude-code-side-quest`, GPL-2.0-or-later (MIT up to 0.3.0), as it ships the Doom engine. Releases come from release-please's pull requests.
- What 1.0.0 still needs is in the `v1.0.0` milestone.
