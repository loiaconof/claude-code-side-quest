# Contributing to Side Quest

Thanks for wanting to help. New games, fixes and ideas are all welcome.

- **An idea for a game, or a question:** start a [discussion](https://github.com/loiaconof/claude-code-side-quest/discussions), or open an issue with the *Game idea* form.
- **A bug:** run `/side-quest report` in Claude Code and paste what it prints into the *Bug report* form.
- **A security problem:** report it privately, as [SECURITY.md](SECURITY.md) says.

Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).

## Setting up

You need [Claude Code](https://claude.com/claude-code) 2.1.275 or later. The mod is developed on 2.1.346.

```sh
git clone https://github.com/loiaconof/claude-code-side-quest.git
cd claude-code-side-quest
claude --plugin-dir .
```

In that session, saving a file reloads the mod. Type `/side-quest` to open the pane. The first load writes the `claude-code` types to `.claude-plugin/types/` (git-ignored); after it, your editor and `tsc` find them.

How the mod is built: [ARCHITECTURE.md](ARCHITECTURE.md). The project's rules, which coding agents read too: [AGENTS.md](AGENTS.md).

## Checks

Run these before opening a pull request. CI runs the first two.

```sh
claude plugin validate . --profile directory   # manifests, hooks, types, directory rules
claude plugin test .                           # tests/*.test.ts(x)
npx -p typescript tsc -p .                     # type-check (after the first --plugin-dir load)
```

Tests run on both the `terminal` and `desktop` surfaces. Give every `Button` a stable `key`: tests find and press buttons by it.

## Adding a game

1. Make the game's folder, `hooks/games/<game>/`.
2. Give it a `manifest.ts`: its id (the folder's name), title, blurb, and `isReady: true` once it plays.
3. In `hooks/games/index.ts`, import the manifest and list it in `GAMES`.
4. Have `hooks/register.tsx` draw the game when it is picked.
5. Keep its rules in pure functions, and test them along with the screen.

A turn-based game can be drawn with `Button`s in the hooks module and works on every surface, like Stack Dive's. A real-time game draws its board in a `Client` module, like Snake's: see ARCHITECTURE.md.

**The look.** A game's screen sits inside the cabinet: draw it with `hooks/cabinet.ts` (`cabinetFor`, the screen's borders, `messageScreen`) and `hooks/rows.tsx`, and the colors from `hooks/arcade.ts`. Every row is as wide as the cabinet; `tests/cabinet.test.ts` checks it. The pane's ground is forced dark, so every `Text` sets a `color` from `ARCADE`. Theme colors and `dimColor` can come out dark on dark. A blinking text swaps its color, never its words.

**State.** Every value kept in `$.state` is declared in `types/index.d.ts`. Bump an atom's `shape` tag when its value changes meaning.

**Freedoom's engine.** `hooks/games/doom/engine.wasm` and `freedoom1.wad.z` are built, never edited. To change the engine, change its C sources in `vendor/doomgeneric/` (mark the change with `Side Quest` and the date, and list it in `vendor/README.md`), then run `sh tools/doom/build.sh`, which needs [zig](https://ziglang.org) (`brew install zig`). `python3 tools/doom/wad.py` downloads the Freedoom release, checks it and makes the IWAD again. The tests play a stand-in engine, `tests/fixtures/doom-stand-in.c`, as the test kit reads no files; after changing what the engine exports, change it too and run `sh tools/doom/stand-in.sh`.

## Pull requests

- Write everything in English: code, comments, UI text, tests, docs.
- Title the pull request in [Conventional Commits](https://www.conventionalcommits.org/) form: `feat: add Tic-tac-toe`, `fix: snake turns twice on one key`, `docs: …`, `test: …`, `refactor: …`, `chore: …`, `ci: …`. A check enforces it.
- Pull requests are squash-merged, so the title becomes the commit on `main`. That title decides the next version: `fix:` gives a patch, `feat:` a minor version, and `feat!:` (or a `BREAKING CHANGE:` footer) a breaking release.
- Leave versions and `CHANGELOG.md` alone. release-please updates them in its release pull request.
