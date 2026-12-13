// The arcade look that every screen of the pane shares: a vector cabinet of
// cyan lines on a dark screen, spaced capitals and zero-padded scores. The
// cabinet itself is drawn by ./cabinet.ts.
//
// The pane's ground is forced dark (see `ARCADE.screen`), so every text sets
// its own color from this palette: the theme's default colors could be dark
// too, and vanish on it.

export const ARCADE = {
  /** The pane's ground: a dark CRT screen. */
  screen: '#07070f',
  /** Every other playfield row, a shade lighter: scanlines. */
  scanline: '#0d0d1a',
  /** The cabinet's lines, and the keys and labels drawn in them. */
  line: '#8ff8ff',
  /** Hints, versions, and what is not ready yet. */
  dim: '#4fa6b0',
  /** Names, marquee letters and the keys that act now. */
  ink: '#ffffff',
  /** Prompts and the high score's label. */
  title: '#ffe600',
  /** 1UP and food. */
  accent: '#ff2e88',
  /** The snake. */
  go: '#39ff14',
  /** The snake's head. */
  head: '#d4ff8a',
  /** Game over. */
  danger: '#ff3b30',
  /** Score digits and plain text on the screen. */
  text: '#f0f0ff',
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
