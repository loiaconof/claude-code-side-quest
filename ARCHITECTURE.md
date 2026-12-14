# Architecture

Side Quest is a Claude Code mod: a hooks module the engine loads, with no build step. This page is the map for anyone who wants to change it or add a game.

## The pieces

```
.claude-plugin/plugin.json        the mod's manifest: name, version, the state contract
.claude-plugin/marketplace.json   makes the repository a marketplace of one plugin
hooks/hooks.json                  names the module the engine loads: register.tsx
hooks/register.tsx                the command, the screens, the messages from the boards
hooks/arcade.ts                   the palette and the text helpers every screen shares
hooks/cabinet.ts                  the cabinet's layout: tiers, borders, marquee, deck, menu, as rows
hooks/rows.tsx                    draws a row of the cabinet as Text
hooks/version.ts                  the version shown in the menu and the report
hooks/games/index.ts              the registry: the menu's games, in order
hooks/games/types.ts              what a game's manifest holds
hooks/games/<game>/manifest.ts    a game's id, title, blurb and whether it is ready
hooks/games/snake/rules.ts        Snake's rules, as pure functions
hooks/games/snake/board.tsx       Snake's board, a Client surface module
hooks/games/snake/keys.ts         the keys the pane passes on to the board
hooks/games/snake/keep.ts         how the hooks module keeps the game for a board drawn anew
hooks/games/stack-dive/content.ts  Stack Dive's monsters, items, traps and depths, as tables
hooks/games/stack-dive/level.ts    the seeded random numbers and the making of a depth
hooks/games/stack-dive/rules.ts    a run's rules, as pure functions: a turn, the monsters' plans, sight
hooks/games/stack-dive/screen.ts   the run in the cabinet: borders, end screens, deck keys and Buttons
hooks/games/stack-dive/cells.ts    the terminal's picture: a tile 3 by 2 cells; the map in half blocks
hooks/games/stack-dive/glyphs.ts   the terminal's characters: a symbol for each drawing, walls as lines
hooks/games/stack-dive/svg.ts      the picture elsewhere: line drawings as an Svg
types/index.d.ts                  the state contract: every value kept in $.state
tests/                            claude plugin test: rules, screens, boards, report
```

## How a session meets the mod

1. **`session.start`**: `register.tsx` registers `/side-quest`. The command is `immediate`, so it runs even while Claude is working.
2. **`command.run`**: `/side-quest` opens the pane with `$.ui.open`, asking for the cabinet's dark ground (`ARCADE.screen`). `/side-quest report` prints the versions, the system and the pane's last size instead.
3. **`ui.render` on `Pane`**: draws the cabinet around the screen the `screen` atom names. An empty value is the menu; any other value is a game's id.
4. **`ui.key` on the pane** (terminal only): passes Snake's keys on to its board, plays Stack Dive's keys, and takes `M` back to the menu (see below).

## State

Five atoms, all declared in `types/index.d.ts`:

| Atom | Holds | `shape` tag |
| --- | --- | --- |
| `side-quest.screen` | the screen on show: `''` for the menu, else a game's id | `screen-1` |
| `side-quest.snakeBest` | the best Snake score of the session (food eaten) | `snake-best-1` |
| `side-quest.snakeKeys` | the newest keys the pane heard for the Snake board, numbered | `snake-keys-1` |
| `side-quest.diveRun` | the Stack Dive run of the session, or null before the first | `dive-run-2` |
| `side-quest.diveBest` | the best Stack Dive score of the session | `dive-best-1` |

`$.state` outlives a reload of the module, while the module's own variables start over. When the meaning of a value changes, bump its `shape` tag: a value an older version stored is then dropped instead of misread.

## Games

Each game is a folder under `hooks/games/` with a `manifest.ts`. The registry (`hooks/games/index.ts`) imports each manifest by hand, because the hooks module cannot list folders. Picking a game in the menu sets the `screen` atom to its id, and `register.tsx` draws it.

### Real-time games: a `Client` board

A game that needs its own clock and keys (Snake) draws its board in a **`Client` surface module**, `hooks/games/snake/board.tsx`. It runs on the drawing thread, with:

- **local state** (`surface.state` / `setState`): the game itself. The engine drops it with the `Client`, which it draws anew whenever the pane moves (beside the chat, under it, minimized) or closes and opens again. So the hooks module keeps one game for each surface (a session drawn on the terminal and the desktop plays one on each), in a module variable: not an atom, as it changes every step and nothing is drawn from it but the handover. The rules are pure functions in `keep.ts`, tested as sequences of posts; `tests/board.test.ts` runs the board itself on a stand-in surface that keeps its posts, so a test can lose one, which the test kit cannot. A new board claims the game, again until it is handed it, and plays nothing before: its keys wait, played on a game of its own and dropped on a kept one, which the player has not seen. Not handed it within a second, it plays its own; a handover that comes later still brings the kept game back, paused. Its first claim heard makes it the owner, and a claim again from a board heard before changes nothing, so an older board never takes the game back; the pane, drawn anew, hands the owner the game kept, which it takes up, paused. The handover names the board, so the last drawing a pane opened again shows first, with props meant for the board before, hands a new one nothing. From then on the game is kept from the owner alone; a board drawn before plays on, unsaved. An empty keep takes a claim, never a game, so a board on its way out cannot bring back a game left for the menu. Each post carries the best score its board finished: `surface.post` sends one a frame, and N or M pressed as the snake crashes replaces the finished game's post. Going back to the menu drops it, as the game is over; so does a module reload.
- **a frame clock** (`surface.every`): one tick every 25 ms moves the snake when its step time has passed (faster as it eats) and blinks the prompt in the screen's bottom border.
- **keys** (`surface.onKey`): arrows or WASD to steer, `p` to pause, `n` for a new game, `m` for the menu. They reach `onKey` once the board itself holds the focus: a click, or on the desktop `$.ui.focus`.
- **a channel to the hooks module** (`surface.post`): `{ type: 'menu' }`, `{ type: 'claim', by }` and `{ type: 'game', by, game }`, each with `best`, heard in `register.tsx` by the `ui.message` hook, which keeps the game and makes a finished game's score the best. A post replaces one not yet delivered in the same frame, so the board posts no game after asking for the menu.

The pane hands the board its props: the best score, whether the pane holds the keyboard (the board pauses when it loses it), the pane's size, from which the board works out the same cabinet as the pane (`cabinetFor` in `cabinet.ts`) and draws the screen inside it, borders included, the keys the pane heard for it, and the handover of the game kept. When that size changes, the board fits the playfield to it (`resize` in `rules.ts`): a game not started starts over at the new size; a game under way keeps the snake and the food, moved in as little as it takes, and pauses. A snake too long for the new playfield waits, paused, and the screen says so as the too-small screen does (`tooSmallScreen`), with the size the snake needs, until the pane grows back or N starts a new game.

On the terminal a `Client` in a docked pane hears keys only after a click on it, while the pane hears them as soon as it holds the keyboard. So `register.tsx` hooks `ui.key` for the pane, named keys only: on the Snake screen it keeps each move, pause or new-game key in the `snakeKeys` atom, numbered (`heard` in `keys.ts`), and takes it. The redraw hands the board the newest keys; it plays those newer than the last it took (`unseen`). Keys heard before a board was drawn are not its own. `M` is heard there too: on any screen but the menu it goes back to the menu. The MENU key reads `(M) MENU`, which a Button's hotkey would draw as `m: (M) MENU`, so the Button keeps a hotkey only off the terminal.

The rules (`rules.ts`) are pure functions, `newGame`, `steer`, `step` and friends, with the random source passed in, so tests drive them without a clock.

Only the terminal and the desktop app draw a `Client`. On other surfaces the Snake screen shows a short note.

### Turn-based games: drawn by the hooks module

A game where nothing moves until the player does (Stack Dive) needs no clock and no `Client`: `register.tsx` draws it in the cabinet like the menu, on every surface, from one atom, `diveRun`. A key is one turn: `update($, diveRun, run => turn(run, action))`, so keys pressed fast are played in order, and the drawing follows the atom. The keys reach it two ways. On the terminal the `ui.key` hook hears them (arrows, WASD, `E`, `L`, `N`), and only while the game's screen is drawn, not the too-small one; elsewhere, where `ui.key` is not raised, they are the Buttons under the screen, with hotkeys (WASD for the arrows). Each surface has one way, so no key plays twice. `N` starts a new run only once a run is over.

The rules (`rules.ts`) are pure. A run carries its own random state (a 32-bit seed, `Rng` in `level.ts`), so the same run and the same key always give the same turn, and the scroll of time can step back to the snapshot kept in the run. A turn: the hero acts, then each monster does what it announced, then each announces its next turn; the announcement is stored on the monster and done as stored, and `marks` turns it into what the screen shows: an arrow where it goes, a red mark with the damage where it hits. Random choices are rolled a turn ahead for the same reason. `makeDepth` builds a depth as a 3 by 3 grid of rooms joined by a random spanning tree and a loop or two; the treasure room is a leaf of that tree, so its one door is the locked one, and the boss's room is the farthest from the entrance that no other room is reached through, as DEADLOCK seals its room and beating it ends the run. The tests hold those properties over many seeds.

The picture differs by surface. Where the pane draws `Svg` (desktop, VS Code, mobile), `svg.ts` draws the view as neon line drawings, sized to the screen's cells, between two walls of `│`. The terminal draws a tile as 4 by 2 cells, about square (`cells.ts`, `TILE_W` and `TILE_H`). A cell holds one character of the font and no drawing of ours, so each drawing becomes the symbol most like it, in its color (`glyphs.ts`), in the tile's top left cell. Three things take three cells across and two down: you, `☻` over a cape (`◢▀◣`); a monster, its symbol between two marks of its own (`╲ж╱`) over a bar of its HP (`▰▰▱`, a notch a third of it); and a thing on the ground, its symbol over its name in three letters (`FRK`). The cells to its right and below carry the lines to the next tile, so walls are unbroken box-drawing lines, as the desktop's neon lines, corridors are dashed, and a door is a gap between two posts. A hit fills its tile red, the damage in the top right cell, clear of the one hit. Every symbol is one column wide. The map (L) packs two tiles in a cell, as `▀`, the upper tile the text color and the lower one the background.

## The look

The pane is a vector arcade cabinet drawn in box characters: a marquee on top, the screen, then the control deck, the coin door and the base. `hooks/cabinet.ts` lays it out as pure functions that return rows, each row a list of colored segments exactly as wide as the cabinet; `hooks/rows.tsx` draws a row as `Text`, and `register.tsx` draws the segments flagged as a button inside a `Button`.

- **Width**: the screen is `cells` two-column cells wide, 8 to 24, plus its two walls, whatever the pane leaves.
- **Height**: the screen keeps 16 rows where it can, and the cabinet grows around it in tiers, by the pane's rows. **S** (under 22) is the screen's borders alone: the name and version on top, the prompts and keys at the bottom, `(M) MENU` under it. **M** (22) adds the marquee and a one-row deck. **L** (28) adds a second marquee line, a deck of key columns, the coin door and a base of hints. **XL** (34, and wide enough for the logo) draws the marquee as a tube logo and puts the joystick on its stick. A pane too short for a full S screen shrinks the screen, down to 5 rows.
- **Bigger panes**: past its largest size (50 columns, and 34 rows in XL) the cabinet grows no more and sits in the middle of the pane, the room it leaves split on both sides. The pane's outer `Box` centers it: across on every surface, and down on the terminal and desktop, where it takes the pane's `bodyRows` as its least height.
- **Narrow panes**: every row gives way by steps, longest text first: the scores drop the name, then their labels; the deck drops its labels, then the stick and `[ESC]`; a menu row drops the label of its score.
- **Too small**: the smallest cabinet is 18 columns by 8 rows (`MIN_COLUMNS`, `MIN_ROWS`). Below either, on the terminal and desktop, the pane shows a screen that says so instead (`tooSmallRows`): the size it needs, its size now with the missing side in red, and what to do. It shortens by steps like the rest: in tier S's frame from 5 rows, the lines alone from 2 to 4, one line on one. Its title blinks as the prompts do: on the Snake screen the board draws it, on its own clock, so the game stays, paused, until the pane grows back; elsewhere the pane draws it, and a `$.clock` timer redraws the pane while it shows. A minimized pane on the desktop (`widget`) is small on purpose and keeps its cabinet, and other surfaces may not count the pane in cells, so there the cabinet is drawn whatever the size says.

`hooks/arcade.ts` holds the palette and the text helpers: `marquee` for spaced capitals, `center`, and `scoreText` for five-digit scores. The pane's ground is forced dark, so every `Text` sets its own color from `ARCADE`. Theme colors and `dimColor` could be dark too, and vanish. The cabinet is drawn in characters inside a `mono` Box, and solid pixels are spaces with a background color: no emoji, and half blocks only in the terminal (Stack Dive's map), as a desktop font may lack them.

## Tests

`claude plugin test .` runs `tests/*.test.ts(x)` in an environment like the one the hooks run in:

- `snake.test.tsx`: the rules, the keys the pane passes on, then the board through `$.ui.mount` on `terminal` and `desktop`. Keys and the frame clock are driven with the mounted drawing's `key` and `advance`. The test kit does not raise `ui.key`, so the pane's own path is checked in a live terminal session.
- `stack-dive-rules.test.ts`: Stack Dive's rules one by one (combat, every monster and boss, healing, slots, items, traps, levels), the monsters doing what they announced, and the making of a depth over many seeds.
- `stack-dive.test.tsx`: Stack Dive in the pane on `terminal` and `desktop`: picking it, a turn by its Buttons, the map, the menu keeping the run, the hotkeys, and every row as wide as the cabinet in narrow and short panes.
- `menu.test.tsx`: the menu at every tier, a game's placeholder screen, the MENU key, and `/side-quest` opening the pane.
- `report.test.tsx`: `/side-quest report` and the version in the menu.
- `cabinet.test.ts`: the tiers and their boundaries, the rows at 40 columns as designed, every row as wide as the cabinet at every width and tier, and the too-small screen at the sizes designed and filling every small pane exactly.
- `arcade.test.ts`: the look's helpers.

Tests find buttons by `key`, so every `Button` has a stable one.

## Releases

Commits on `main` follow Conventional Commits. release-please keeps a release pull request open. Merging it tags `vX.Y.Z`, writes `CHANGELOG.md`, and sets the version in both `.claude-plugin/plugin.json` and `hooks/version.ts`. People who installed the mod get it with `claude plugin update side-quest`.

release-please opens that pull request with a fine-grained personal access token, kept in the repository's `RELEASE_PLEASE_TOKEN` secret, so the pull request runs CI like any other. The token reaches this repository only, with read and write access to Contents, Pull requests and Issues. When it expires, release-please fails until a new one replaces it.
