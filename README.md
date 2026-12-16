# Side Quest

[![CI](https://github.com/loiaconof/claude-code-side-quest/actions/workflows/ci.yml/badge.svg)](https://github.com/loiaconof/claude-code-side-quest/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/loiaconof/claude-code-side-quest)](https://github.com/loiaconof/claude-code-side-quest/releases)
[![License: GPL-2.0-or-later](https://img.shields.io/badge/license-GPL--2.0--or--later-blue.svg)](LICENSE)

Arcade games in a pane beside the chat, for the minutes while Claude works. Side Quest is a Claude Code mod. Its pane looks like a vector arcade cabinet: neon lines on a dark screen, a marquee, a control deck, five-digit scores. The cabinet grows with the pane: a short one keeps just the screen, a tall one adds the deck, the coin door and a logo. The game pauses on its own when you go back to the prompt.

![Side Quest: Snake played in a pane beside the Claude Code chat](docs/demo.gif)

> Status: Snake, Stack Dive and Freedoom are playable.

## Install

At the prompt of a Claude Code session in a terminal:

```
/plugin install side-quest --marketplace loiaconof/claude-code-side-quest
```

Answer `y` to add the marketplace, then pick a scope (Enter for your user). The mod is active at once, in that session and in every one after.

From a shell:

```sh
claude plugin install side-quest --marketplace loiaconof/claude-code-side-quest
```

In the desktop app, where `/plugin` does not run: click **+** next to the prompt box, then **Plugins**, **Add marketplace** with `loiaconof/claude-code-side-quest`, then **Add plugin**.

To update: `claude plugin update side-quest`, then `/reload-plugins`.

## Requirements

- Claude Code 2.1.275 or later (developed and tested on 2.1.346).
- To see the pane **beside** the chat, the terminal needs the fullscreen layout and at least 110 columns. Otherwise the pane opens above the prompt.
- Snake plays in the terminal and in the desktop app; other surfaces show a note in its place. Stack Dive plays in the terminal, in symbols and lines, and in the desktop app, in line drawings; VS Code and the mobile apps draw it too, with buttons for its keys. Freedoom plays in the terminal only, with no sound; other surfaces show a note in its place.
- Freedoom needs a Claude Code that runs WebAssembly in a mod and draws a `Raster`; it was made on 2.1.346, and older versions were not tried. Where those are missing, Freedoom cannot start; Snake and Stack Dive do not need them.
- Installing downloads about 12 MB, 9 of them Freedoom's levels.
- The pane needs at least 18 columns and 8 rows. A smaller one says so, and a game in play waits, paused, until it grows back. So does a snake grown too long for a smaller pane.

## Usage

| Action | Keys |
| --- | --- |
| Open the pane | `/side-quest` (works while Claude is working too) |
| Move between the chat and the pane | `Ctrl+X` then `Tab`, or a click (the pane opens with the keys when the prompt is empty) |
| Pick a game | its number, or arrows and `Enter` |
| Back to the menu | `M` |
| Back to the prompt | `Esc` |
| Resize the pane | `Ctrl+X` then an arrow |
| Close the pane | `Ctrl+X` then `X` |

### Snake

The snake starts when you press an arrow key, eats `()` to grow (10 points each), and speeds up as it eats. Hitting a wall or its own body ends the game. It pauses on its own when the pane loses the keyboard. In the terminal, while the pane has the keys, the board has them too: no click needed. In the desktop app, click the board if the arrows do not steer it.

| Action | Keys |
| --- | --- |
| Steer | arrow keys, or `W` `A` `S` `D` |
| Pause and resume | `P` or `Space` |
| New game | `N`, or `Enter` after a game ends |
| Back to the menu | `M` |

### Stack Dive

A turn-based dive down the call stack: three depths, `main()`, `parse()` and `eval()`, each a level of rooms bigger than the screen, with a boss guarding the stairs: LEAK, RACE and, at the bottom, DEADLOCK. Beat DEADLOCK to clear the stack. Nothing moves until you do: every key is one turn, and each monster shows what it will do next, an arrow where it goes and a red mark with the damage where it hits. Step off the mark and the hit misses.

- **Fighting**: walk into a monster to hit it. Damage is fixed: your attack, or its attack less your armor.
- **Monsters**: a BUG chases you, a GLITCH wanders and jumps, a NULL walks through walls, a ZOMBIE gets up again unless you hit it on the ground.
- **Growing**: beaten monsters give experience; each level adds HP and heals you. Walking heals too, 1 HP after 3 steps, then 5, 8, 13…, starting over when you are hit.
- **Five slots, no bag**: weapon, armor, accessory, key and one item. Step on something to take it; what it replaces stays on the floor. Accessories: PROFILER shows the monsters' plans two turns ahead, MUTEX keeps DEADLOCK and some traps off you, MAP shows traps and more of the corridors.
- **Items**: patches heal 4 HP; scrolls of time (one turn back), fire, ice, mapping, teleport, shield and fear.
- **Traps** hide in the rooms: SEGFAULT hurts, JUMP throws you somewhere else, LOCK holds you two turns.
- **Each depth** has a treasure room behind a locked door; its key lies in another room.
- **Score**: monsters, bits, depths reached, and a bonus for clearing the stack in few turns. A run lasts the session; the menu keeps it while you play something else.

| Action | Keys |
| --- | --- |
| Move, or hit what is in the way | arrow keys, or `W` `A` `S` `D` |
| Use the item | `E` |
| Map | `L` |
| New run, once a run is over | `N` |
| Back to the menu | `M` |

In the desktop app the keys under the screen are buttons; there `W` `A` `S` `D` move, as the arrow keys reach only the terminal's pane.

In the terminal each thing is one character, the symbol most like its drawing on the desktop, in a tile of 4 by 2 cells, about square; you, a monster or a thing on the ground take three cells across and two down:

| Symbols | What they are |
| --- | --- |
| `☻` over `◢▀◣` | you, in your cape |
| `╲ж╱` `▚≋▞` `[Ø]` `⌐ƶ¬` (`ƶᶻᶻ` down) `·•·` | BUG, GLITCH, NULL, ZOMBIE, LEAK's drop |
| `≈⍥≈` `»⇄«` `⊏⊠⊐` | the bosses: LEAK, RACE, DEADLOCK |
| `▰▰▱` | under a monster, its HP: each notch a third |
| `ψ` `Ⅱ` `ϟ` | weapons: FORK, PIPE, KILL -9 |
| `Ʊ` `⊔` `▥` | armor: FIREWALL, SANDBOX, CONTAINER |
| `⊙` `⍝` `◫` | accessories: PROFILER, MUTEX, MAP |
| `⚷` `✚` `▤` `◉` | the key, a patch, a scroll (one color each), bits |
| `×` `⇅` `♯` | traps: SEGFAULT, JUMP, LOCK |
| `─│┌┐` `·` `┄┆` | walls, floor, corridors |
| `║` `═` `▟` | doors (red while shut), stairs |
| `↑↓←→` `◌` | where a monster goes, where it lands |

Under each thing on the ground stands its name in three letters, in its color: `FRK` `PIP` `K-9` (weapons), `FWL` `SBX` `CTR` (armor), `PRF` `MTX` `MAP` (accessories), `KEY`, `PCH`, the scrolls `TIM` `FIR` `ICE` `MPG` `TEL` `SHD` `FEA`, `BIT`; the traps `SEG` `JMP` `LCK`; the stairs `DWN`.

### Freedoom

The Doom engine, playing [Freedoom](https://freedoom.github.io)'s free levels: Phase 1, four episodes of nine maps, 36 in all. It starts on the first map at the third skill, "hurt me plenty"; Q opens the engine's own menu, for a new game at another skill or episode. It plays in the terminal only, four pixels a cell, at up to 35 frames a second. Picked from the menu, it takes the whole window, the chat hidden; beside the chat it sits in the cabinet like the other games. In the whole window of a terminal 200 columns by 50 rows the picture is 240 by 90 pixels, and the engine draws every column for it, none doubled. `Z` puts it beside the chat, and back in the whole window; `Esc` goes back to the prompt. The bigger the window, or the smaller the terminal's font, the finer the picture. There is no sound and no saving: the game lasts the session, and the menu keeps it while you play something else. It pauses on its own when the pane loses the keyboard.

The top border shows the map and your health, armor and ammo, as Doom's status bar would; health turns red at 25 and under.

| Action | Keys |
| --- | --- |
| Forward, back | `↑` `↓`, or `W` `S` |
| Turn | `←` `→` |
| Strafe | `A` `D` |
| Fire | `Space` or `F` |
| Open doors, press switches | `E` |
| Weapons | `1` to `7` |
| Map | `Tab` |
| Doom's menu, and back out of it | `Q` (`Esc` goes back to the prompt) |
| Choose in Doom's menu | arrows, `Enter`, `Y`, `N` |
| Pause | `P` |
| New game, once the engine stopped | `N` |
| The whole window, or beside the chat | `Z` |
| Back to the menu | `M` |

The terminal tells a mod when a key is pressed, never when it is let go. So a press holds its key down for a moment, and holding the key, the terminal's own key repeat holds it on: to run, hold the arrow. Turning and moving together, as on a keyboard made for games, cannot be done: the terminal repeats only the last key held. While Freedoom plays in the whole window it takes a little more than half of one CPU core; paused, almost nothing.

In VS Code's terminal on a Mac, two macOS typing aids get in the way of a held key: holding a letter shows a menu of its accents instead of repeating it, and two spaces become a period. The game still gets the keys, but each one takes the keys to the prompt for a moment. To turn both off in VS Code alone, run these and restart VS Code:

```sh
defaults write com.microsoft.VSCode ApplePressAndHoldEnabled -bool false
defaults write com.microsoft.VSCode NSAutomaticPeriodSubstitutionEnabled -bool false
```

`defaults delete com.microsoft.VSCode ApplePressAndHoldEnabled` (and the same for the other) brings them back.

Doom is © id Software, and "Doom" is its trademark; the engine is GPL, the levels are Freedoom's, BSD. Credits and licenses: [hooks/games/doom/CREDITS.md](hooks/games/doom/CREDITS.md).

## Found a bug?

Run `/side-quest report` in Claude Code. It prints the versions, your system and the pane's size, with no paths or names. Paste it into a [bug report](https://github.com/loiaconof/claude-code-side-quest/issues/new?template=bug_report.yml).

## Contributing

New games are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) covers setting up, the checks, adding a game and the pull request rules. [ARCHITECTURE.md](ARCHITECTURE.md) explains how the mod is built.

To try a local copy:

```sh
git clone https://github.com/loiaconof/claude-code-side-quest.git
cd claude-code-side-quest
claude --plugin-dir .
```

## License

Side Quest is free software: you can redistribute it and/or modify it under the terms of the [GNU General Public License](LICENSE) as published by the Free Software Foundation, either version 2 of the License or (at your option) any later version. It is GPL because it ships the Doom engine, which is.

Versions up to 0.3.0 were released under the MIT license, and stay so.

Freedoom's credits and licenses: [hooks/games/doom/CREDITS.md](hooks/games/doom/CREDITS.md).
