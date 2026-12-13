# Side Quest

[![CI](https://github.com/loiaconof/claude-code-side-quest/actions/workflows/ci.yml/badge.svg)](https://github.com/loiaconof/claude-code-side-quest/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/loiaconof/claude-code-side-quest)](https://github.com/loiaconof/claude-code-side-quest/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Arcade games in a pane beside the chat, for the minutes while Claude works. Side Quest is a Claude Code mod. Its pane looks like a vector arcade cabinet: neon lines on a dark screen, a marquee, a control deck, five-digit scores. The cabinet grows with the pane: a short one keeps just the screen, a tall one adds the deck, the coin door and a logo. The game pauses on its own when you go back to the prompt.

![Side Quest: Snake played in a pane beside the Claude Code chat](docs/demo.gif)

> Status: Snake is playable; two more slots wait for games.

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
- Snake plays in the terminal and in the desktop app. Other surfaces show the menu only.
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

[MIT](LICENSE)
