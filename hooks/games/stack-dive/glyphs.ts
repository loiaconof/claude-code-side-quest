// Stack Dive's characters in the terminal (cells.ts sets them in a tile of 4
// by 2 cells). A terminal cell holds one character of its font, so each of our
// drawings (svg.ts, the desktop's) becomes the symbol most like it, in the
// drawing's own color: walls are lines, as the desktop's neon lines; corridors
// are dashed. A monster takes three cells across, a figure around its symbol,
// with a bar of its HP below.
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
/**
 * You as a tile draws you: your face over a cape, three cells across and two
 * down, the cape half a row tall: a solid shape nothing else in the game has,
 * so you are found at once, light enough beside the monsters' lines.
 */
export const HERO_FIGURE: readonly [string, string] = [' ☻ ', '◢▀◣']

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

/**
 * A monster as a tile draws it: its symbol between two marks of its own, so
 * each has a shape: the bug's feelers, the glitch's noise, the null's empty
 * box, the zombie's arms out, a drop's splash, the bosses' leak, race and lock.
 * Three cells, in the monster's color; its HP bar goes below.
 */
export const MONSTER_FIGURES: Readonly<Record<MonsterKind, string>> = {
  bug: '╲ж╱',
  glitch: '▚≋▞',
  null: '[Ø]',
  zombie: '⌐ƶ¬',
  drop: '·•·',
  leak: '≈⍥≈',
  race: '»⇄«',
  deadlock: '⊏⊠⊐',
}
/** A zombie on the ground, asleep till it gets up. */
export const ZOMBIE_DOWN_FIGURE = 'ƶᶻᶻ'

/** A monster's HP bar: as many notches as its figure is wide, full in its color, empty dim. */
export const HP_NOTCHES = 3
export const HP_FULL = '▰'
export const HP_EMPTY = '▱'

/** The full notches for `hp` of `max`: each a third of `max`, rounded up, so a monster alive shows one at least. */
export const hpNotches = (hp: number, max: number) =>
  hp <= 0 ? 0 : Math.min(HP_NOTCHES, Math.ceil((hp / Math.max(1, max)) * HP_NOTCHES))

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

/**
 * What lies on the ground as a tile draws it: its symbol in the middle of the
 * top row, and below it its name in three letters, in its color, so the
 * scrolls, one symbol in seven colors, tell apart at a glance.
 */
export const ITEM_NAMES: Readonly<Record<ItemId | 'bits', string>> = {
  fork: 'FRK',
  pipe: 'PIP',
  kill9: 'K-9',
  firewall: 'FWL',
  sandbox: 'SBX',
  container: 'CTR',
  profiler: 'PRF',
  mutex: 'MTX',
  map: 'MAP',
  key: 'KEY',
  patch: 'PCH',
  time: 'TIM',
  fire: 'FIR',
  ice: 'ICE',
  mapping: 'MPG',
  teleport: 'TEL',
  shield: 'SHD',
  fear: 'FEA',
  bits: 'BIT',
}
export const TRAP_NAMES: Readonly<Record<TrapKind, string>> = { segfault: 'SEG', jump: 'JMP', lock: 'LCK' }
export const STAIRS_NAME = 'DWN'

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
