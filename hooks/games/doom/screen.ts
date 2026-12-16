// Freedoom's screen in the cabinet, as pure functions.
//
// Beside the chat Freedoom sits in the cabinet of the other games, at their
// size and in the middle of a bigger pane. In the whole window every cell is
// pixels: the cabinet is drawn in tier S, borders only, as wide as the window
// and as tall (doomCabinet). Either way the view (frame.ts) sits in the middle
// of the screen, 4:3.
//
// Doom's own status bar cannot be read at this size, so the engine draws the
// view without it (doomgeneric_sidequest.c) and the top border says the
// numbers: the level, HP, armor and ammo.

import { ARCADE } from '../../arcade'
import { CHROME_ROWS, CELL_COLUMNS, MIN_COLUMNS, edge, hint, screenBottom, screenCorners, seg, spread } from '../../cabinet'
import type { Cabinet, Item, Row } from '../../cabinet'
import type { DoomStatus } from './engine'
import { viewFor } from './frame'
import type { View } from './frame'

/** The cabinet for Freedoom in the whole window: tier S, as big as the window. */
export function doomCabinet(columns: number, rows: number): Cabinet {
  const width = Math.max(MIN_COLUMNS, columns)
  const inner = width - 2

  return {
    tier: 'S',
    cells: Math.floor(inner / CELL_COLUMNS),
    inner,
    width,
    screenRows: Math.max(1, rows - CHROME_ROWS.S),
  }
}

/** Where the view sits on the screen: its size, and the blank cells around it. */
export type Layout = {
  readonly view: View
  readonly left: number
  readonly right: number
  readonly above: number
  readonly below: number
}

/** The view centered on the cabinet's screen, or undefined where none fits. */
export function layoutFor(cabinet: Cabinet): Layout | undefined {
  const view = viewFor(cabinet.inner, cabinet.screenRows)
  if (!view) return undefined
  const across = cabinet.inner - view.columns
  const down = cabinet.screenRows - view.rows

  return {
    view,
    left: Math.floor(across / 2),
    right: across - Math.floor(across / 2),
    above: Math.floor(down / 2),
    below: down - Math.floor(down / 2),
  }
}

const padded = (segs: Row): Item => ({ segs, pad: true })
const NAME = 'FREEDOOM'

/** The ammo, or "--" for a weapon that needs none: fist and chainsaw. */
const ammoText = (ammo: number | undefined) => (ammo === undefined ? '--' : String(ammo))

/**
 * The top border: the name, the level and the player's numbers while a level
 * is played, PAUSED while the pane does not hold the keys. Narrower, the
 * name goes first, then the level.
 */
export function doomTop(cabinet: Cabinet, status: DoomStatus | undefined, isPaused: boolean): Row {
  const { width } = cabinet
  const corners = screenCorners(cabinet)
  const name = padded([seg(NAME, ARCADE.ink, true)])
  const ends = { lead: 1, tail: 1 }
  const plain = edge(width, corners[0], '═', corners[1])
  const fits = (...items: Item[]) => spread(width, corners, '═', items, items.length > 1 ? ends : 'center')
  const first = <T,>(...rows: (T | undefined)[]) => rows.find(one => one !== undefined)

  const paused = padded([seg('PAUSED', ARCADE.title, true)])
  if (isPaused) return first(fits(name, paused), fits(paused)) ?? plain
  if (!status?.inLevel) return first(fits(name)) ?? plain

  const level = padded([seg(`E${status.episode}M${status.map}`, ARCADE.line)])
  const low = status.health <= 25
  const numbers = (labels: boolean) =>
    padded([
      ...(labels ? [seg('HP ', ARCADE.accent, true)] : []),
      seg(String(Math.max(0, status.health)), low ? ARCADE.danger : ARCADE.text, low),
      seg(labels ? '  AR ' : ' ', labels ? ARCADE.line : ARCADE.dim, labels),
      seg(String(status.armor), ARCADE.text),
      seg(labels ? '  AMMO ' : ' ', labels ? ARCADE.title : ARCADE.dim, labels),
      seg(ammoText(status.ammo), ARCADE.text),
    ])

  return (
    first(
      fits(name, level, numbers(true)),
      fits(level, numbers(true)),
      fits(numbers(true)),
      fits(numbers(false)),
      fits(name),
    ) ?? plain
  )
}

/** What Z does in the whole window: the pane goes back beside the chat. */
const EXIT_FULL = 'Z EXIT FULL SCREEN'

/**
 * The bottom border: what the keys do, as much as fits. Under a deck (tiers L
 * and XL) only the keys the deck and base leave out. In the whole window Z,
 * the way back beside the chat, comes first and is the last to go.
 */
export function doomBottom(cabinet: Cabinet, isWhole = false): Row {
  if (cabinet.tier === 'L' || cabinet.tier === 'XL') {
    return screenBottom(cabinet, hint('A D STRAFE', 'E USE', 'TAB MAP'), hint('E USE', 'TAB MAP'), hint('E USE'))
  }

  const exit = isWhole ? [EXIT_FULL] : []
  return screenBottom(
    cabinet,
    hint(...exit, 'ARROWS MOVE', 'A D STRAFE', 'SPACE FIRE', 'E USE', '1-7 WEAPON', 'TAB MAP', 'Q OPTIONS', 'ESC CHAT'),
    hint(...exit, 'ARROWS MOVE', 'SPACE FIRE', 'E USE', 'TAB MAP', 'Q OPTIONS', 'ESC CHAT'),
    hint(...exit, 'ARROWS MOVE', 'SPACE FIRE', 'E USE', 'ESC CHAT'),
    hint(...exit, 'SPACE FIRE', 'E USE', 'ESC CHAT'),
    hint(...exit, 'SPACE FIRE', 'E USE'),
    ...(isWhole ? [hint(EXIT_FULL), hint('Z EXIT FULL')] : []),
  )
}
