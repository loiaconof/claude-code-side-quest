// Keys that leave the pane for the prompt box. Keys read at once (two pressed
// together, an arrow and a letter, or several while the terminal was busy)
// never reach `ui.key`, and a key whose `ui.key` hook answered after 50 ms
// goes on all the same. The pane has no use for them as text, so they leave it
// for the prompt box, and the keys go with them: in a game, the end of the
// fight. They come back as edits of the prompt box: letters read at once as
// one edit naming no key, a burst; a letter read with an arrow, or a late key,
// as an edit of its own. While the pane held the keys a moment ago, the edit
// is the pane's: the register module plays its keys there (a late key was
// played already), leaves the prompt box as it was, and gives the pane the
// keys back.

/**
 * How long after the pane let the keys go an edit at the prompt is still the
 * pane's. A key that leaves it is an edit at once, and the pane is drawn
 * without the keys at once; a person who leaves on purpose takes longer to
 * type.
 */
export const BURST_GRACE_MS = 150
/**
 * The most characters a burst holds. A paste comes as one edit too, and is
 * the prompt's: a longer edit is taken for one, as no hand presses so many
 * keys at once.
 */
export const BURST_MOST = 12

/** Whether an edit naming no key could be keys read at once: one to BURST_MOST characters. */
export const isBurst = (text: string): boolean => {
  const length = [...text].length

  return length >= 1 && length <= BURST_MOST
}

/**
 * How soon after `ui.key` heard a key an edit of that same key is the late
 * key coming back, played already: the hooks module hears the one, draws the
 * pane without the keys, and hears the other, back to back.
 */
export const ECHO_MS = 100

/** The last key `ui.key` took, as it names it, and when. */
export type Heard = { readonly key: string; readonly at: number }

/** Whether an edit of `key` at `now` is a key `ui.key` heard too late: played already. */
export const isEcho = (heard: Heard | undefined, key: string, now: number): boolean =>
  heard !== undefined && heard.key === key && now - heard.at <= ECHO_MS

/** Whether the pane held the keys when last drawn on the terminal, and since when it does not. */
export type PaneKeys = { readonly isHeld: boolean; readonly lostAt: number }

export const NO_KEYS: PaneKeys = { isHeld: false, lostAt: Number.NEGATIVE_INFINITY }

/** The pane drawn at `now`, holding the keys or not. */
export const drawnWith = (was: PaneKeys, isHeld: boolean, now: number): PaneKeys =>
  was.isHeld && !isHeld ? { isHeld, lostAt: now } : { isHeld, lostAt: was.lostAt }

/** Whether a burst at the prompt at `now` is the pane's: it held the keys, or let them go a moment ago. */
export const isPanesBurst = (keys: PaneKeys, now: number): boolean =>
  keys.isHeld || now - keys.lostAt <= BURST_GRACE_MS

/** A key as `ui.key` names it: a space, a tab and a newline by name, any other as it is. */
export function keyName(key: string): string {
  if (key === ' ') return 'space'
  if (key === '\t') return 'tab'
  if (key === '\r' || key === '\n') return 'return'

  return key
}

/**
 * The key an edit's character was typed with. macOS holds a letter down as a
 * menu of its accents, not as a key repeat (`ŵ` for W), where the setting
 * ApplePressAndHoldEnabled asks for it, as it does in VS Code: the accent
 * comes as text, and plays as its letter.
 */
export function editKey(char: string): string {
  const base = char.normalize('NFD').replace(/\p{Mn}/gu, '')

  return keyName([...base].length === 1 ? base : char)
}

/** The keys a burst's text names, as `ui.key` names them, an accent as its letter. */
export const burstKeys = (text: string): string[] => [...text].map(editKey)
