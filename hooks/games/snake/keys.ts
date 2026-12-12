// The keys the pane passes on to the Snake board, as pure functions.
//
// On the terminal a `Client` in a docked pane hears keys only after a click
// on it, while the pane hears them as soon as it holds the keyboard. The
// hooks module keeps the newest of Snake's keys in session state (`heard`)
// and draws the board with them; the board takes the ones it has not seen
// (`unseen`).

import type { PaneKey, SnakeKeys } from '../../../types'

/** The keys the pane passes on: moves, pause and a new game. */
export const BOARD_KEYS: readonly string[] = [
  'up',
  'down',
  'left',
  'right',
  'w',
  'a',
  's',
  'd',
  'p',
  'space',
  'n',
  'return',
]

/** How many keys are kept: more than a burst between two redraws. */
export const KEPT_KEYS = 8

/** The kept keys with `key` added, numbered one past the newest. */
export function heard(keys: SnakeKeys, key: string): SnakeKeys {
  const seq = (keys[keys.length - 1]?.seq ?? 0) + 1

  return [...keys, { seq, key }].slice(-KEPT_KEYS)
}

/** The `seq` of the newest kept key, or 0. */
export function newestSeq(keys: SnakeKeys): number {
  return keys[keys.length - 1]?.seq ?? 0
}

/** The kept keys newer than `seq`, oldest first. */
export function unseen(keys: SnakeKeys, seq: number): PaneKey[] {
  return keys.filter(one => one.seq > seq)
}
