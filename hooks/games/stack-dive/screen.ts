// Stack Dive in the cabinet: the screen's borders, what lies between them for
// each moment of a run, and the deck's keys. Pure, as cabinet.ts is: rows of
// colored runs, each as wide as the cabinet.

import { ARCADE, scoreText, spaced } from '../../arcade'
import { messageScreen, scoresTop, screenBottom, screenTop, seg } from '../../cabinet'
import type { Cabinet, DeckKey, Row, Seg } from '../../cabinet'
import { DEPTHS } from './content'
import type { Action, Run } from './rules'

export const TITLE = 'Stack Dive'

/** The Buttons of the game: the arrows, E, L and N. */
export const DIVE_BUTTONS = {
  up: 'dive:up',
  down: 'dive:down',
  left: 'dive:left',
  right: 'dive:right',
  use: 'dive:use',
  map: 'dive:map',
  new: 'dive:new',
} as const

export type DiveButton = (typeof DIVE_BUTTONS)[keyof typeof DIVE_BUTTONS]

/** What each Button does: a turn, the map, or a new run. */
export const BUTTON_ACTION: Readonly<Record<DiveButton, Action | 'map' | 'new'>> = {
  'dive:up': 'up',
  'dive:down': 'down',
  'dive:left': 'left',
  'dive:right': 'right',
  'dive:use': 'use',
  'dive:map': 'map',
  'dive:new': 'new',
}

/** The hotkey of each Button where Buttons take hotkeys (not the terminal, where the pane hears the keys). */
export const BUTTON_HOTKEY: Readonly<Record<DiveButton, string>> = {
  'dive:up': 'w',
  'dive:down': 's',
  'dive:left': 'a',
  'dive:right': 'd',
  'dive:use': 'e',
  'dive:map': 'l',
  'dive:new': 'n',
}

/** The keys the pane hears for the game on the terminal, and what each does. */
export const DIVE_KEYS: Readonly<Record<string, Action | 'map' | 'new'>> = {
  up: 'up',
  down: 'down',
  left: 'left',
  right: 'right',
  w: 'up',
  s: 'down',
  a: 'left',
  d: 'right',
  e: 'use',
  l: 'map',
  n: 'new',
}

export const isDiveButton = (key: string): key is DiveButton => key in BUTTON_ACTION

/** The deck while playing: the arrows, USE, MAP, then `rest` (MENU and Esc); after a run, NEW instead. */
export function diveKeys(run: Run, rest: readonly DeckKey[]): DeckKey[] {
  if (run.status !== 'playing') {
    return [{ key: '(N)', label: 'NEW', kind: 'live', button: DIVE_BUTTONS.new }, ...rest]
  }

  return [
    {
      key: '←↑↓→',
      label: 'MOVE',
      kind: 'stick',
      buttons: [DIVE_BUTTONS.left, DIVE_BUTTONS.up, DIVE_BUTTONS.down, DIVE_BUTTONS.right],
    },
    { key: '(E)', label: 'USE', kind: run.hero.item ? 'live' : 'off', button: DIVE_BUTTONS.use },
    { key: '(L)', label: run.mapOpen ? 'BACK' : 'MAP', kind: 'live', button: DIVE_BUTTONS.map },
    ...rest,
  ]
}

/** The top border: the name and the scores. */
export const diveTop = (cabinet: Cabinet, run: Run, best: number) =>
  run.mapOpen && run.status === 'playing'
    ? screenTop(cabinet, 'Map')
    : scoresTop(cabinet, TITLE, scoreText(run.score), scoreText(Math.max(best, run.score)))

const two = (value: number) => String(value).padStart(2, '0')

/** The bottom border: what happened this turn, else depth, HP and level. */
export function diveBottom(cabinet: Cabinet, run: Run): Row {
  const sep = seg(' ═ ', ARCADE.line)
  const hero = run.hero
  const low = hero.hp * 3 <= hero.maxHp
  const hp: Seg[] = [
    seg('HP', ARCADE.line),
    seg(` ${two(hero.hp)}`, low ? ARCADE.danger : ARCADE.go, true),
    seg(`/${two(hero.maxHp)}`, ARCADE.text),
  ]
  const lv: Seg[] = [seg('LV', ARCADE.line), seg(` ${hero.lv}`, ARCADE.text, true)]
  const depth: Seg[] = [seg('DEPTH', ARCADE.line), seg(` ${run.depth}`, ARCADE.text, true)]
  const stats = [
    [...depth, sep, ...hp, sep, ...lv],
    [...hp, sep, ...lv],
    [...hp],
  ]
  if (run.status !== 'playing') return screenBottom(cabinet, ...stats)
  if (run.mapOpen) {
    const name = DEPTHS[run.depth - 1]!.name
    return screenBottom(
      cabinet,
      [...depth, seg(` ${name}`, ARCADE.text), sep, seg('(L) BACK', ARCADE.title, true)],
      [...depth, sep, seg('(L) BACK', ARCADE.title, true)],
      [seg('(L) BACK', ARCADE.title, true)],
    )
  }

  // What happened, with the HP beside it where it fits, so a fight never hides them.
  const said = run.messages.map(text => [seg(text, ARCADE.title, true)] as Row)
  const all = run.messages.length > 1 ? [[seg(run.messages.join(' · '), ARCADE.title, true)] as Row] : []
  const hpNow: Seg[] = [seg('HP', ARCADE.line), seg(` ${two(hero.hp)}`, low ? ARCADE.danger : ARCADE.go, true)]
  const withHp = (text: Row): Row => [...text, sep, ...hpNow]

  return screenBottom(cabinet, ...all.map(withHp), ...said.map(withHp), ...all, ...said, ...stats)
}

/** The run's stack, deepest first, as a trace reads. */
function trace(run: Run): Row[] {
  const frames = DEPTHS.slice(0, run.depth)
    .map((one, index) => ({ name: one.name, depth: index + 1 }))
    .reverse()
  const width = Math.max(...frames.map(one => one.name.length))

  return frames.map(one => [
    seg('at ', ARCADE.dim),
    seg(one.name.padEnd(width), ARCADE.text, true),
    seg(` DEPTH ${one.depth}`, ARCADE.dim),
  ])
}

/** The screen after the last turn: what beat the hero and its stack trace, or the win. */
export function endScreen(cabinet: Cabinet, run: Run): Row[] {
  const score: Row = [seg('SCORE ', ARCADE.line), seg(scoreText(run.score), ARCADE.title, true)]
  const more: Row = [seg(`LV ${run.hero.lv} · TURN ${run.turn}`, ARCADE.dim)]
  const blank: Row = []
  const press: Row = [seg('(N) NEW RUN', ARCADE.ink, true)]
  if (run.status === 'won') {
    return messageScreen(cabinet, [
      [seg(spaced('Stack clear'), ARCADE.go, true)],
      blank,
      [seg('DEADLOCK FIXED', ARCADE.text)],
      [seg('main() returned 0', ARCADE.dim)],
      blank,
      score,
      more,
      blank,
      press,
    ])
  }

  const lines: Row[] = [
    [seg(spaced('Game over'), ARCADE.danger, true)],
    blank,
    [seg('UNCAUGHT ', ARCADE.dim), seg(run.killer ?? 'ERROR', ARCADE.danger, true)],
    ...trace(run),
    blank,
    score,
    more,
    blank,
    press,
  ]
  // Short screens keep the top, the score and the key.
  const fit = lines.length <= cabinet.screenRows ? lines : [lines[0]!, lines[2]!, score, press]

  return messageScreen(cabinet, fit)
}
