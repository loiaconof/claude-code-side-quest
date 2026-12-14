// Stack Dive's characters in the terminal, one character each (cells.ts sets
// it in a tile of 3 by 2 cells). A terminal cell holds one character of its
// font, so each of our drawings (svg.ts, the desktop's) becomes the symbol most
// like it, in the drawing's own color: walls are lines, as the desktop's neon
// lines; corridors are dashed.
//
// Every symbol is one column wide: none is East Asian wide or an emoji, so
// rows stay as wide as the cabinet. Some are "ambiguous" (box drawing, arrows,
// ж): one column too, unless a terminal is set to draw those wide.

import { ARCADE } from '../../arcade'
import type { ItemId, MonsterKind, TrapKind } from './content'

/** A tile's character and its color. */
export type Sign = { readonly char: string; readonly color: string; readonly bold?: boolean }

const { ink: INK, line: LINE, dim: DIM, title: TITLE, accent: ACCENT, go: GO, danger: DANGER, text: TEXT } = ARCADE

/** You: the face of the one diving. */
export const HERO_SIGN: Sign = { char: '☻', color: INK, bold: true }

export const MONSTER_SIGNS: Readonly<Record<MonsterKind, Sign>> = {
  bug: { char: 'ж', color: ACCENT },
  glitch: { char: '≋', color: TITLE },
  null: { char: 'Ø', color: TEXT },
  zombie: { char: 'ƶ', color: GO },
  drop: { char: '•', color: DANGER },
  leak: { char: '⍥', color: DANGER, bold: true },
  race: { char: '⇄', color: DANGER, bold: true },
  deadlock: { char: '⊠', color: DANGER, bold: true },
}

/** A zombie on the ground. */
export const ZOMBIE_DOWN_SIGN: Sign = { char: 'ᶻ', color: DIM }

/** The scrolls share one sign, each in its own color. */
export const SCROLL_COLOR: Readonly<Partial<Record<ItemId, string>>> = {
  time: TITLE,
  fire: DANGER,
  ice: LINE,
  mapping: GO,
  teleport: ACCENT,
  shield: INK,
  fear: DIM,
}

const scroll = (item: ItemId): Sign => ({ char: '▤', color: SCROLL_COLOR[item]! })

export const ITEM_SIGNS: Readonly<Record<ItemId | 'bits', Sign>> = {
  fork: { char: 'ψ', color: INK },
  pipe: { char: 'Ⅱ', color: INK },
  kill9: { char: 'ϟ', color: DANGER },
  firewall: { char: 'Ʊ', color: LINE },
  sandbox: { char: '⊔', color: LINE },
  container: { char: '▥', color: GO },
  profiler: { char: '⊙', color: LINE },
  mutex: { char: '⍝', color: TITLE },
  map: { char: '◫', color: LINE },
  key: { char: '⚷', color: TITLE },
  patch: { char: '✚', color: GO },
  time: scroll('time'),
  fire: scroll('fire'),
  ice: scroll('ice'),
  mapping: scroll('mapping'),
  teleport: scroll('teleport'),
  shield: scroll('shield'),
  fear: scroll('fear'),
  bits: { char: '◉', color: TITLE },
}

export const TRAP_SIGNS: Readonly<Record<TrapKind, Sign>> = {
  segfault: { char: '×', color: DANGER },
  jump: { char: '⇅', color: ACCENT },
  lock: { char: '♯', color: TITLE },
}

/** The stairs down. */
export const STAIRS_SIGN: Sign = { char: '▟', color: INK }

/** A room's floor in sight: a faint dot, as on the desktop. */
export const FLOOR_SIGN: Sign = { char: '·', color: ARCADE.unlit }

/** An empty slot. */
export const EMPTY_SLOT_SIGN: Sign = { char: '□', color: ARCADE.unlit }

/** Where a monster goes next, pointing the way it moves. */
export const ARROWS: Readonly<Record<'up' | 'down' | 'left' | 'right', string>> = {
  up: '↑',
  down: '↓',
  left: '←',
  right: '→',
}

/** Where a monster lands (a jump) or leaves something (a drop). */
export const RING = '◌'

// Lines by the sides they reach, as bits: up 1, right 2, down 4, left 8.
/** A wall's line. */
export const WALL_LINES = ['─', '│', '─', '└', '│', '│', '┌', '├', '─', '┘', '─', '┴', '┐', '┤', '┬', '┼'] as const
/** A corridor's dashed line, its bends rounded. */
export const CORRIDOR_LINES = ['·', '┆', '┄', '╰', '┆', '┆', '╭', '├', '┄', '╯', '┄', '┴', '╮', '┤', '┬', '┼'] as const

/** A door: two posts across its wall, yellow; barred and red while shut. */
export const doorChar = (isAcross: boolean, isShut: boolean) => (isAcross ? (isShut ? '╫' : '║') : isShut ? '╪' : '═')

/** A monster's own color. */
export const monsterColor = (kind: MonsterKind) => MONSTER_SIGNS[kind].color
