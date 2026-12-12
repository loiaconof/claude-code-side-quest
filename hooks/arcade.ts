// The arcade cabinet look that every screen of the pane shares: neon on a
// dark screen, double-line bezels, spaced capitals and zero-padded scores.
//
// The pane's ground is forced dark (see `ARCADE.screen`), so every text sets
// its own color from this palette: the theme's default colors could be dark
// too, and vanish on it.

export const ARCADE = {
  /** The pane's ground: a dark CRT screen. */
  screen: '#07070f',
  /** Every other playfield row, a shade lighter: scanlines. */
  scanline: '#0d0d1a',
  /** Bezels and frames. */
  frame: '#00e5ff',
  /** Titles and high scores. */
  title: '#ffe600',
  /** 1UP, stars, food. */
  accent: '#ff2e88',
  /** Ready to play; the snake. */
  go: '#39ff14',
  /** The snake's head. */
  head: '#d4ff8a',
  /** Game over. */
  danger: '#ff3b30',
  /** Plain text. */
  text: '#f0f0ff',
  /** Hints, and what is not ready yet. */
  muted: '#8a8ab0',
  /** A blinking text in its off phase: still there, barely lit. */
  unlit: '#2a2a40',
} as const

/** How often a blinking text turns on or off, in milliseconds. */
export const BLINK_MS = 500

/** Spaced capitals, as a marquee spells: "GAME OVER" becomes "G A M E   O V E R". */
export function spaced(text: string) {
  return text.toUpperCase().split('').join(' ')
}

/** `text` centered in exactly `width` columns, cut when it is longer. */
export function center(text: string, width: number) {
  if (text.length >= width) return text.slice(0, width)
  const left = Math.floor((width - text.length) / 2)

  return ' '.repeat(left) + text + ' '.repeat(width - text.length - left)
}

/** The spaced form of `text` when it fits `width`, else the plain capitals. */
export function marquee(text: string, width: number) {
  const wide = spaced(text)

  return wide.length <= width ? wide : text.toUpperCase()
}

/** A score as a cabinet shows it: five digits, zero-padded. */
export function scoreText(points: number) {
  return String(Math.max(0, Math.floor(points))).padStart(5, '0')
}

/** The pieces of a double-line bezel `inner` columns wide inside. */
export function bezel(inner: number) {
  const edge = '═'.repeat(Math.max(0, inner))

  return { top: `╔${edge}╗`, bottom: `╚${edge}╝`, side: '║' }
}
