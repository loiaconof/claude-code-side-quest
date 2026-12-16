// Freedoom's keys, as pure functions: which terminal key is which Doom key,
// and how long each press holds it down.
//
// The terminal reports presses alone, never a key let go. Holding a key
// sends it again and again (the system's key repeat), after a first pause.
// So a press holds its Doom key down for a while: a key that moves holds long
// enough to bridge that first pause, and each repeat holds it on a little
// more. Once nothing has renewed it, the key is let go.
//
// Every press, a repeat too, is a key down for the game: Doom's menus move
// once for each, and in play a key down already stays down.
//
// In the whole window the pane hears no key itself: a `Client` there takes
// them (catcher.tsx) and posts the last few, numbered (`caughtKeys`).

import { burstKeys } from '../../burst'

/** Doom's codes for its keys (vendor/doomgeneric/doomkeys.h). */
export const DOOM = {
  right: 0xae,
  left: 0xac,
  up: 0xad,
  down: 0xaf,
  strafeLeft: 0xa0,
  strafeRight: 0xa1,
  use: 0xa2,
  fire: 0xa3,
  escape: 27,
  enter: 13,
  tab: 9,
  pause: 0xff,
} as const

/** The terminal's keys Freedoom plays, by the name `ui.key` gives them. */
export const DOOM_KEYS: Readonly<Record<string, number>> = {
  up: DOOM.up,
  w: DOOM.up,
  down: DOOM.down,
  s: DOOM.down,
  left: DOOM.left,
  right: DOOM.right,
  a: DOOM.strafeLeft,
  d: DOOM.strafeRight,
  space: DOOM.fire,
  f: DOOM.fire,
  e: DOOM.use,
  tab: DOOM.tab,
  q: DOOM.escape,
  return: DOOM.enter,
  y: 'y'.charCodeAt(0),
  n: 'n'.charCodeAt(0),
  p: DOOM.pause,
  ...Object.fromEntries(['1', '2', '3', '4', '5', '6', '7'].map(digit => [digit, digit.charCodeAt(0)])),
}

/**
 * Every character a keyboard types: on Freedoom's screen each one stays there,
 * played or not. A pane lets text it has no use for go to the prompt, keys and
 * all, and a key typed next to a Doom key (or a capital, under Caps Lock)
 * would end the game's turn at the keyboard. Esc is no text: it still goes
 * back to the prompt.
 */
export const TYPED_KEYS: readonly string[] = [
  ...Array.from({ length: 0x7e - 0x21 + 1 }, (_, index) => String.fromCharCode(0x21 + index)),
  // Letters and signs of the European keyboards, the Italian one first.
  ...'àèéìòùç°§£€ÀÈÉÌÒÙÇäöüßÄÖÜñÑâêîôûëïÿœæøåÂÊÎÔÛËÏŒÆØÅ¿¡«»´¨'.split(''),
]

/** A key as Freedoom plays it: a capital (Shift, Caps Lock) as its own letter. */
export const doomKey = (key: string): string => (key.length === 1 ? key.toLowerCase() : key)

/** The keys that move you: held long enough on the first press to reach the key repeat. */
const MOVES: ReadonlySet<number> = new Set([
  DOOM.up,
  DOOM.down,
  DOOM.left,
  DOOM.right,
  DOOM.strafeLeft,
  DOOM.strafeRight,
  DOOM.fire,
])

/** How long a first press of a key that moves holds it, in milliseconds. */
export const MOVE_HOLD_MS = 260
/** How long each repeat of a held key holds it on. */
export const REPEAT_HOLD_MS = 140
/** How long a press of any other key holds it: two tics, so the game sees it. */
export const TAP_HOLD_MS = 70

/** A key held down, and when it is let go unless renewed. */
export type Hold = { readonly code: number; readonly until: number }

/** The keys held down now. */
export type Held = readonly Hold[]

/**
 * The keys held once `code` is pressed at `now`: a key already held is held
 * on (a repeat), any other is held anew.
 */
export function press(held: Held, code: number, now: number): Held {
  const known = held.find(one => one.code === code)
  if (known) {
    const until = Math.max(known.until, now + REPEAT_HOLD_MS)

    return held.map(one => (one === known ? { code, until } : one))
  }

  return [...held, { code, until: now + (MOVES.has(code) ? MOVE_HOLD_MS : TAP_HOLD_MS) }]
}

/** The keys still held at `now`, and those let go, which the game must hear go up. */
export function release(held: Held, now: number): { held: Held; up: number[] } {
  const up = held.filter(one => one.until <= now).map(one => one.code)

  return { held: up.length > 0 ? held.filter(one => one.until > now) : held, up }
}

/** A key the catcher heard in the whole window, numbered from 1 in its order. */
export type CaughtKey = { readonly seq: number; readonly key: string }

/** What the catcher posts: its newest keys, the last CAUGHT_KEPT of them. */
export type CatcherMessage = { readonly type: 'doom-keys'; readonly recent: readonly CaughtKey[] }

/** How many keys a catcher's post repeats: two posts in one frame leave the later alone. */
export const CAUGHT_KEPT = 16

/** The names a `Client` gives special keys: any other key of several characters is keys read at once. */
const NAMED = /^(up|down|left|right|return|enter|tab|backspace|delete|pageup|pagedown|home|end|insert|escape|space|f\d{1,2})$/

/**
 * The keys a catcher's post holds past number `since`, as `ui.key` names
 * them, and the newest number. Keys read at once come as one key of several
 * characters: each is its own key here, an accent as its letter. A newest
 * number below `since` is a new catcher, counting from 1 again: all its keys
 * are new.
 */
export function caughtKeys(recent: readonly CaughtKey[], since: number): { keys: string[]; last: number } {
  const keys: string[] = []
  const newest = recent.at(-1)?.seq ?? since
  let last = newest < since ? 0 : since
  for (const one of recent) {
    if (one.seq <= last || one.key.length === 0) continue
    last = one.seq
    keys.push(...(NAMED.test(one.key) ? [one.key] : burstKeys(one.key)))
  }

  return { keys, last }
}

/** Whether `data` is a catcher's post: what `ui.message` hears is anyone's plain data. */
export function isCatcherMessage(data: unknown): data is CatcherMessage {
  const message = data as Partial<CatcherMessage> | null
  return (
    message?.type === 'doom-keys' &&
    Array.isArray(message.recent) &&
    message.recent.every(one => typeof one?.seq === 'number' && typeof one.key === 'string')
  )
}
