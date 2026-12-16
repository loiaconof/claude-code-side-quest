// Freedoom's frame as terminal cells, as pure functions.
//
// The engine draws 320 by 200 pixels, each an index in a palette of 256
// colors (engine.ts). The pane shows them in a `Raster`, four pixels a cell,
// two across and two down, drawn with the quadrant characters (`▘`, `▀`,
// `▞`…): a cell has two colors, its character's and its background. A cell is
// about twice as tall as it is wide, so its pixels are twice as tall as wide,
// and the view keeps Doom's 4:3.
//
// The four pixels split in two by brightness, the split that leaves each side
// closest to its own average, and each side takes that average. Each pixel's
// color is the average of a few of the frame's pixels it covers, every other
// one across and down: the engine draws in low detail, each column two pixels
// wide, so the other column is the same; and a row next to another is close
// to it. In the pane beside the chat that is two of the frame's pixels a view
// pixel, read 17 times a second; more in a smaller view.

import { SCREEN_HEIGHT, SCREEN_WIDTH } from './engine'
import type { Frame } from './engine'

/** The view's size in cells: twice `columns` pixels across, twice `rows` down. */
export type View = { readonly columns: number; readonly rows: number }

/**
 * The quadrant characters, by the quarters of the cell in the foreground
 * color: bit 0 the upper left, 1 the upper right, 2 the lower left. The lower
 * right is always the background: the two colors can swap, so these eight
 * make every way of splitting four quarters in two.
 */
export const QUADRANTS = [0x20, 0x2598, 0x259d, 0x2580, 0x2596, 0x258c, 0x259e, 0x259b] as const

/**
 * The largest 4:3 view that fits `columns` by `rows` cells, or undefined when
 * not even a sliver does.
 */
export function viewFor(columns: number, rows: number): View | undefined {
  // A cell is twice as tall as wide: across, 4 cell widths for 3 down, 8 columns for 3 rows.
  const fitRows = Math.min(rows, Math.floor((columns * 3) / 8))
  const fitColumns = Math.min(columns, Math.round((fitRows * 8) / 3))
  if (fitRows < 1 || fitColumns < 1) return undefined

  return { columns: fitColumns, rows: fitRows }
}

/** How many columns the engine draws across in low detail, each two of the frame's pixels wide. */
export const LOW_DETAIL_COLUMNS = 160

/**
 * Whether the view shows more than the engine draws in low detail: two pixels
 * a cell across, past 80 columns. Then every column is drawn, at a cost of
 * about a third more of the engine's time.
 */
export function wantsDetail(view: View): boolean {
  return view.columns * 2 > LOW_DETAIL_COLUMNS
}

/** Where each of `count` view pixels starts in a line of `size` frame pixels, and the last ends: each covers one at least. */
function spans(count: number, size: number): Int32Array {
  const edges = new Int32Array(count + 1)
  for (let index = 0; index <= count; index++) edges[index] = Math.floor((index * size) / count)
  for (let index = 0; index < count; index++) if (edges[index + 1]! <= edges[index]!) edges[index + 1] = edges[index]! + 1

  return edges
}

/** How many pixels apart, across and down, the frame's pixels averaged are, at most. */
const STRIDE = 2

/** The frame's pixels each view pixel averages: how many, and where. */
type Taps = { readonly count: number; readonly at: Int32Array }

/** The last view's taps: a pane being resized makes a new view at every step. */
let lastTaps: { readonly key: string; readonly taps: Taps } | undefined

/**
 * Where, along a line of `size` frame pixels, each of `pixels` view pixels
 * takes its `count` taps: spread evenly over the frame pixels it covers.
 */
function axisTaps(pixels: number, size: number, count: number): Int32Array {
  const edges = spans(pixels, size)
  const at = new Int32Array(pixels * count)
  for (let pixel = 0; pixel < pixels; pixel++) {
    const start = Math.min(edges[pixel]!, size - 1)
    const end = Math.min(Math.max(edges[pixel + 1]!, start + 1), size)
    for (let tap = 0; tap < count; tap++) at[pixel * count + tap] = start + Math.floor(((tap + 0.5) * (end - start)) / count)
  }

  return at
}

/**
 * For each quarter of each cell, upper left, upper right, lower left, lower
 * right, the frame's pixels its color is the average of: as many across and
 * down as the frame's pixels it covers, STRIDE apart, spread over them. The
 * same count for every quarter of the view.
 */
function tapsFor(view: View): Taps {
  const key = `${view.columns}x${view.rows}`
  if (lastTaps?.key === key) return lastTaps.taps
  const across = Math.max(1, Math.round(SCREEN_WIDTH / (view.columns * 2) / STRIDE))
  const down = Math.max(1, Math.round(SCREEN_HEIGHT / (view.rows * 2) / STRIDE))
  const xs = axisTaps(view.columns * 2, SCREEN_WIDTH, across)
  const ys = axisTaps(view.rows * 2, SCREEN_HEIGHT, down)
  const count = across * down
  const at = new Int32Array(view.columns * view.rows * 4 * count)
  let tap = 0
  for (let row = 0; row < view.rows; row++) {
    for (let column = 0; column < view.columns; column++) {
      for (let quarter = 0; quarter < 4; quarter++) {
        const x = (column * 2 + (quarter & 1)) * across
        const y = (row * 2 + (quarter >> 1)) * down
        for (let downTap = 0; downTap < down; downTap++) {
          const line = ys[y + downTap]! * SCREEN_WIDTH
          for (let acrossTap = 0; acrossTap < across; acrossTap++) at[tap++] = line + xs[x + acrossTap]!
        }
      }
    }
  }
  const taps = { count, at }
  lastTaps = { key, taps }

  return taps
}

/**
 * Which quarters of a cell go in the foreground (QUADRANTS), from their
 * brightness, upper left, upper right, lower left, lower right: the split in
 * two whose sides are each closest to their own average. For each split, each
 * side's sum squared over its size, added: the largest leaves the least error.
 * A tie keeps the earlier split, so a cell of one color is a space.
 */
function splitOf(a: number, b: number, c: number, d: number): number {
  const all = a + b + c + d
  let best = (all * all) / 4
  let mask = 0
  let score = a * a + ((all - a) * (all - a)) / 3
  if (score > best) [best, mask] = [score, 1]
  score = b * b + ((all - b) * (all - b)) / 3
  if (score > best) [best, mask] = [score, 2]
  score = ((a + b) * (a + b) + (c + d) * (c + d)) / 2
  if (score > best) [best, mask] = [score, 3]
  score = c * c + ((all - c) * (all - c)) / 3
  if (score > best) [best, mask] = [score, 4]
  score = ((a + c) * (a + c) + (b + d) * (b + d)) / 2
  if (score > best) [best, mask] = [score, 5]
  score = ((b + c) * (b + c) + (a + d) * (a + d)) / 2
  if (score > best) [best, mask] = [score, 6]
  score = ((a + b + c) * (a + b + c)) / 3 + d * d
  if (score > best) mask = 7

  return mask
}

/** A color's brightness, with green counted most, as the eye does: on the same scale as a sum of its channels times 8. */
const brightness = (red: number, green: number, blue: number) => 2 * red + 5 * green + blue

/**
 * The view's cells, as `Raster` takes them: row by row, each cell three
 * little-endian u32, its character, foreground and background.
 */
export function frameWords(frame: Frame, view: View): Uint32Array {
  const taps = tapsFor(view)

  return taps.count === 1 ? pointWords(frame, view, taps.at) : averageWords(frame, view, taps)
}

/** The cells where each quarter is one of the frame's pixels: a big view, the colors read from the palette by index. */
function pointWords({ pixels, palette }: Frame, view: View, taps: Int32Array): Uint32Array {
  const cells = view.columns * view.rows
  const words = new Uint32Array(cells * 3)
  const light = new Float64Array(256)
  for (let index = 0; index < 256; index++) {
    const color = palette[index]!
    light[index] = brightness((color >>> 16) & 0xff, (color >>> 8) & 0xff, color & 0xff)
  }
  const quarter = new Int32Array(4)
  for (let cell = 0, tap = 0, at = 0; cell < cells; cell++, tap += 4, at += 3) {
    const a = pixels[taps[tap]!]!
    const b = pixels[taps[tap + 1]!]!
    const c = pixels[taps[tap + 2]!]!
    const d = pixels[taps[tap + 3]!]!
    if (a === b && b === c && c === d) {
      words[at] = 0x20
      words[at + 1] = words[at + 2] = palette[a]!
      continue
    }
    const mask = splitOf(light[a]!, light[b]!, light[c]!, light[d]!)
    quarter[0] = a
    quarter[1] = b
    quarter[2] = c
    quarter[3] = d
    let red = 0
    let green = 0
    let blue = 0
    let restRed = 0
    let restGreen = 0
    let restBlue = 0
    let count = 0
    for (let index = 0; index < 4; index++) {
      const color = palette[quarter[index]!]!
      if ((mask >> index) & 1) {
        red += (color >>> 16) & 0xff
        green += (color >>> 8) & 0xff
        blue += color & 0xff
        count++
      } else {
        restRed += (color >>> 16) & 0xff
        restGreen += (color >>> 8) & 0xff
        restBlue += color & 0xff
      }
    }
    const rest = 4 - count
    const background = (Math.round(restRed / rest) << 16) | (Math.round(restGreen / rest) << 8) | Math.round(restBlue / rest)
    words[at] = QUADRANTS[mask]!
    words[at + 1] = count ? (Math.round(red / count) << 16) | (Math.round(green / count) << 8) | Math.round(blue / count) : background
    words[at + 2] = background
  }

  return words
}

/** The cells where each quarter averages a few of the frame's pixels: a smaller view. */
function averageWords({ pixels, palette }: Frame, view: View, { count: perQuarter, at: taps }: Taps): Uint32Array {
  const cells = view.columns * view.rows
  const words = new Uint32Array(cells * 3)
  // Each quarter's red, green and blue, summed over its taps: upper left, upper right, lower left, lower right.
  const color = new Int32Array(12)
  for (let cell = 0, tap = 0, at = 0; cell < cells; cell++, at += 3) {
    for (let channel = 0; channel < 12; channel += 3) {
      let red = 0
      let green = 0
      let blue = 0
      for (const end = tap + perQuarter; tap < end; tap++) {
        const pixel = palette[pixels[taps[tap]!]!]!
        red += (pixel >>> 16) & 0xff
        green += (pixel >>> 8) & 0xff
        blue += pixel & 0xff
      }
      color[channel] = red
      color[channel + 1] = green
      color[channel + 2] = blue
    }
    const mask = splitOf(
      brightness(color[0]!, color[1]!, color[2]!),
      brightness(color[3]!, color[4]!, color[5]!),
      brightness(color[6]!, color[7]!, color[8]!),
      brightness(color[9]!, color[10]!, color[11]!),
    )
    let red = 0
    let green = 0
    let blue = 0
    let count = 0
    for (let quarter = 0; quarter < 3; quarter++) {
      if ((mask >> quarter) & 1) {
        red += color[quarter * 3]!
        green += color[quarter * 3 + 1]!
        blue += color[quarter * 3 + 2]!
        count++
      }
    }
    const rest = perQuarter * (4 - count)
    const background =
      (Math.round((color[0]! + color[3]! + color[6]! + color[9]! - red) / rest) << 16) |
      (Math.round((color[1]! + color[4]! + color[7]! + color[10]! - green) / rest) << 8) |
      Math.round((color[2]! + color[5]! + color[8]! + color[11]! - blue) / rest)
    const taken = perQuarter * count
    words[at] = QUADRANTS[mask]!
    // A cell of one color takes it as its foreground too: one color pair fewer for the terminal.
    words[at + 1] = count
      ? (Math.round(red / taken) << 16) | (Math.round(green / taken) << 8) | Math.round(blue / taken)
      : background
    words[at + 2] = background
  }

  return words
}

/** Blank cells for a view not drawn yet: spaces on black. */
export function blankWords(view: View): Uint32Array {
  const words = new Uint32Array(view.columns * view.rows * 3)
  for (let at = 0; at < words.length; at += 3) words[at] = 0x20

  return words
}

/** `words` as standard padded base64 of their little-endian bytes. */
export function wordsBase64(words: Uint32Array): string {
  const bytes = new Uint8Array(words.buffer, words.byteOffset, words.byteLength)
  // On a big-endian machine the bytes are turned around first: Raster reads little-endian.
  const isLittle = new Uint8Array(Uint32Array.of(1).buffer)[0] === 1
  const ordered = isLittle ? bytes : swapped(bytes)
  // Where the runtime has it, the native encoder (lib es2023 does not know it yet).
  const native = (ordered as Uint8Array & { toBase64?: () => string }).toBase64
  if (native) return native.call(ordered)
  let text = ''
  const CHUNK = 0x6000
  for (let start = 0; start < ordered.length; start += CHUNK) {
    text += String.fromCharCode(...ordered.subarray(start, start + CHUNK))
  }

  return btoa(text)
}

function swapped(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(bytes.length)
  for (let at = 0; at < bytes.length; at += 4) {
    out[at] = bytes[at + 3]!
    out[at + 1] = bytes[at + 2]!
    out[at + 2] = bytes[at + 1]!
    out[at + 3] = bytes[at]!
  }

  return out
}
