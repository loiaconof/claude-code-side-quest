import { describe, expect, test } from 'claude-code/testing'

import { rowWidth } from '../hooks/cabinet'
import { ARCADE } from '../hooks/arcade'
import { SCREEN_HEIGHT, SCREEN_WIDTH } from '../hooks/games/doom/engine'
import type { DoomStatus, Frame } from '../hooks/games/doom/engine'
import { QUADRANTS, blankWords, frameWords, viewFor, wantsDetail, wordsBase64 } from '../hooks/games/doom/frame'
import { DOOM, DOOM_KEYS, MOVE_HOLD_MS, REPEAT_HOLD_MS, TAP_HOLD_MS, TYPED_KEYS, caughtKeys, doomKey, isCatcherMessage, press, release } from '../hooks/games/doom/keys'
import { doomBottom, doomCabinet, doomTop, layoutFor } from '../hooks/games/doom/screen'

/** A frame drawn by `paint(x, y)`, which gives each pixel's color: the palette holds the colors it uses. */
const frame = (paint: (x: number, y: number) => number): Frame => {
  const pixels = new Uint8Array(SCREEN_WIDTH * SCREEN_HEIGHT)
  const palette = new Uint32Array(256)
  const indexes = new Map<number, number>()
  for (let y = 0; y < SCREEN_HEIGHT; y++) {
    for (let x = 0; x < SCREEN_WIDTH; x++) {
      const color = paint(x, y)
      let index = indexes.get(color)
      if (index === undefined) {
        index = indexes.size
        indexes.set(color, index)
        palette[index] = color
      }
      pixels[y * SCREEN_WIDTH + x] = index
    }
  }

  return { pixels, palette }
}

/** Cell `index` of `words`: its character, foreground and background. */
const cell = (words: Uint32Array, index: number) => [...words.subarray(index * 3, index * 3 + 3)]

const playing: DoomStatus = { inLevel: true, episode: 1, map: 3, health: 87, armor: 12, ammo: 40, inMenu: false }

describe('the view', () => {
  test('asks the engine for every column only past what low detail draws', () => {
    expect(wantsDetail({ columns: 80, rows: 30 })).toBe(false)
    expect(wantsDetail({ columns: 81, rows: 30 })).toBe(true)
    expect(wantsDetail({ columns: 120, rows: 45 })).toBe(true)
  })

  test('keeps 4:3 in the room it has, a cell twice as tall as it is wide', () => {
    expect(viewFor(60, 25)).toEqual({ columns: 59, rows: 22 })
    expect(viewFor(100, 20)).toEqual({ columns: 53, rows: 20 })
    for (let columns = 8; columns <= 200; columns += 7) {
      for (let rows = 2; rows <= 60; rows += 5) {
        const view = viewFor(columns, rows)!
        expect(view.columns).toBeLessThanOrEqual(columns)
        expect(view.rows).toBeLessThanOrEqual(rows)
        // Within a column of 4:3: 8 columns for 3 rows.
        expect(Math.abs(view.columns - (view.rows * 2 * 4) / 3)).toBeLessThanOrEqual(1)
      }
    }
  })

  test('is none where not a cell of it fits', () => {
    expect(viewFor(2, 5)).toBeUndefined()
    expect(viewFor(40, 0)).toBeUndefined()
  })
})

describe('the frame in cells', () => {
  const [SPACE, UPPER_LEFT, , UPPER_HALF, , LEFT_HALF, , ALL_BUT_LOWER_RIGHT] = QUADRANTS

  test('a cell of one color is a space in it', () => {
    const words = frameWords(frame(() => 0x112233), { columns: 7, rows: 3 })

    expect(words.length).toBe(7 * 3 * 3)
    for (let index = 0; index < 21; index++) expect(cell(words, index)).toEqual([SPACE, 0x112233, 0x112233])
  })

  test('each cell is four pixels: the top two over the bottom two', () => {
    const words = frameWords(frame((_x, y) => (y < SCREEN_HEIGHT / 2 ? 0xff0000 : 0x0000ff)), { columns: 4, rows: 1 })

    for (let index = 0; index < 4; index++) expect(cell(words, index)).toEqual([UPPER_HALF, 0xff0000, 0x0000ff])
  })

  test('two pixels across a cell: its left over its right', () => {
    const words = frameWords(frame(x => (x < SCREEN_WIDTH / 2 ? 0xffffff : 0)), { columns: 1, rows: 1 })

    expect(cell(words, 0)).toEqual([LEFT_HALF, 0xffffff, 0])
  })

  test('one pixel of its own is drawn in the foreground', () => {
    const upperLeft = frame((x, y) => (x < SCREEN_WIDTH / 2 && y < SCREEN_HEIGHT / 2 ? 0xffffff : 0))

    expect(cell(frameWords(upperLeft, { columns: 1, rows: 1 }), 0)).toEqual([UPPER_LEFT, 0xffffff, 0])
  })

  test('the lower right pixel is always the background: the two colors swap', () => {
    const lowerRight = frame((x, y) => (x >= SCREEN_WIDTH / 2 && y >= SCREEN_HEIGHT / 2 ? 0xffffff : 0))

    expect(cell(frameWords(lowerRight, { columns: 1, rows: 1 }), 0)).toEqual([ALL_BUT_LOWER_RIGHT, 0, 0xffffff])
  })

  test('a cell takes the two colors closest to its four pixels', () => {
    // Bright on the left, two greys on the right: the right side takes their average.
    const paint = (x: number, y: number) => (x < SCREEN_WIDTH / 2 ? 0xffffff : y < SCREEN_HEIGHT / 2 ? 0x202020 : 0x404040)

    expect(cell(frameWords(frame(paint), { columns: 1, rows: 1 }), 0)).toEqual([LEFT_HALF, 0xffffff, 0x303030])
  })

  test('a pixel of the view is the average of those it covers', () => {
    // Stripes two pixels wide, as the engine draws in low detail, white and black: every view pixel covers both.
    const words = frameWords(frame(x => ((x >> 1) % 2 === 0 ? 0xffffff : 0)), { columns: 10, rows: 5 })

    for (let index = 0; index < 50; index++) expect(cell(words, index)).toEqual([SPACE, 0x808080, 0x808080])
  })

  test('every character is a quadrant, one column wide', () => {
    const noise = frame((x, y) => ((x * 7919 + y * 104729) % 97 < 40 ? 0xc0a080 : 0x204060))
    const words = frameWords(noise, { columns: 53, rows: 20 })

    for (let index = 0; index < 53 * 20; index++) expect(QUADRANTS).toContain(cell(words, index)[0])
    for (const char of QUADRANTS) expect(char).toBeLessThan(0x10000)
  })

  test('the pixels take their colors from the palette', () => {
    const red = frame(() => 0xff0000)
    const words = frameWords({ pixels: red.pixels, palette: Uint32Array.of(0x00ff00) }, { columns: 3, rows: 1 })

    for (let index = 0; index < 3; index++) expect(cell(words, index)).toEqual([SPACE, 0x00ff00, 0x00ff00])
  })

  test('a view bigger than the frame still reads inside it', () => {
    const words = frameWords(frame(() => 0x123456), { columns: 400, rows: 150 })

    for (let index = 0; index < 400 * 150; index += 997) expect(cell(words, index)).toEqual([SPACE, 0x123456, 0x123456])
  })

  test('blank cells are spaces on black', () => {
    const words = blankWords({ columns: 3, rows: 2 })

    for (let index = 0; index < 6; index++) expect(cell(words, index)).toEqual([0x20, 0, 0])
  })

  test('the cells go to the Raster as base64 of little-endian words', () => {
    const text = wordsBase64(Uint32Array.of(0x2580, 0x00a1b2c3, 0x01000000))
    const bytes = [...atob(text)].map(char => char.charCodeAt(0))

    expect(bytes).toEqual([0x80, 0x25, 0, 0, 0xc3, 0xb2, 0xa1, 0, 0, 0, 0, 0x01])
    expect(atob(wordsBase64(blankWords({ columns: 80, rows: 30 }))).length).toBe(80 * 30 * 12)
  })
})

describe("the catcher's keys, in the whole window", () => {
  test('a post plays the keys past the last played, and says the newest', () => {
    const recent = [{ seq: 1, key: 'up' }, { seq: 2, key: ' ' }, { seq: 3, key: 'w' }]

    expect(caughtKeys(recent, 0)).toEqual({ keys: ['up', 'space', 'w'], last: 3 })
    expect(caughtKeys(recent, 2)).toEqual({ keys: ['w'], last: 3 })
    expect(caughtKeys(recent, 3)).toEqual({ keys: [], last: 3 })
  })

  test('keys read at once, one key of several characters, are each their own; a named key stays one', () => {
    expect(caughtKeys([{ seq: 1, key: ' w' }], 0).keys).toEqual(['space', 'w'])
    expect(caughtKeys([{ seq: 1, key: 'ŵa' }], 0).keys).toEqual(['w', 'a'])
    expect(caughtKeys([{ seq: 1, key: 'right' }, { seq: 2, key: 'return' }, { seq: 3, key: 'tab' }], 0).keys).toEqual(['right', 'return', 'tab'])
  })

  test('a new catcher counts from 1 again: its keys are all new', () => {
    expect(caughtKeys([{ seq: 1, key: 'w' }, { seq: 2, key: 'a' }], 40)).toEqual({ keys: ['w', 'a'], last: 2 })
  })

  test("only a catcher's post is one", () => {
    expect(isCatcherMessage({ type: 'doom-keys', recent: [{ seq: 1, key: 'w' }] })).toBe(true)
    expect(isCatcherMessage({ type: 'doom-keys', recent: [{ seq: '1', key: 'w' }] })).toBe(false)
    expect(isCatcherMessage({ type: 'game', recent: [] })).toBe(false)
    expect(isCatcherMessage(null)).toBe(false)
  })
})

describe('the keys', () => {
  test('the terminal keys play Doom keys; M stays the menu key', () => {
    expect(DOOM_KEYS.up).toBe(DOOM.up)
    expect(DOOM_KEYS.w).toBe(DOOM.up)
    expect(DOOM_KEYS.a).toBe(DOOM.strafeLeft)
    expect(DOOM_KEYS.space).toBe(DOOM.fire)
    expect(DOOM_KEYS.e).toBe(DOOM.use)
    expect(DOOM_KEYS.q).toBe(DOOM.escape)
    expect(DOOM_KEYS.tab).toBe(DOOM.tab)
    expect(DOOM_KEYS['1']).toBe('1'.charCodeAt(0))
    expect(DOOM_KEYS['7']).toBe('7'.charCodeAt(0))
    expect(DOOM_KEYS.m).toBeUndefined()
  })

  test('every typed key stays on its screen: letters either case, digits, signs, an Italian keyboard', () => {
    for (const key of ['r', 'x', 'z', 'W', 'Q', '8', '0', '!', '?', '-', 'ò', 'à', 'è', 'é', 'ù', 'ì', '°', '§', '£']) {
      expect(TYPED_KEYS).toContain(key)
    }
    // Esc is no text: it goes back to the prompt, as on every screen.
    expect(TYPED_KEYS).not.toContain('escape')
    for (const key of TYPED_KEYS) expect([...key].length).toBe(1)
  })

  test('a capital plays as its own letter, under Shift or Caps Lock', () => {
    expect(DOOM_KEYS[doomKey('W')]).toBe(DOOM.up)
    expect(DOOM_KEYS[doomKey('E')]).toBe(DOOM.use)
    expect(doomKey('M')).toBe('m')
    expect(doomKey('up')).toBe('up')
    expect(doomKey('space')).toBe('space')
  })

  test('a first press of a key that moves holds it long enough to reach the key repeat', () => {
    expect(press([], DOOM.up, 1000)).toEqual([{ code: DOOM.up, until: 1000 + MOVE_HOLD_MS }])
  })

  test('each repeat holds the key on, never shorter than it was', () => {
    const early = press(press([], DOOM.left, 0), DOOM.left, 50)
    expect(early).toEqual([{ code: DOOM.left, until: MOVE_HOLD_MS }])

    expect(press(early, DOOM.left, 200)).toEqual([{ code: DOOM.left, until: 200 + REPEAT_HOLD_MS }])
  })

  test('keys held together are held each on its own', () => {
    const both = press(press([], DOOM.up, 0), DOOM.fire, 100)

    expect(both).toEqual([
      { code: DOOM.up, until: MOVE_HOLD_MS },
      { code: DOOM.fire, until: 100 + MOVE_HOLD_MS },
    ])
  })

  test('any other key is held two tics, so the game sees it', () => {
    expect(press([], DOOM.tab, 10)).toEqual([{ code: DOOM.tab, until: 10 + TAP_HOLD_MS }])
    expect(TAP_HOLD_MS).toBeGreaterThanOrEqual((2 * 1000) / 35)
  })

  test('a key nothing renewed is let go, and the others stay', () => {
    const held = [
      { code: DOOM.up, until: 300 },
      { code: DOOM.fire, until: 500 },
    ]

    expect(release(held, 299)).toEqual({ held, up: [] })
    expect(release(held, 300)).toEqual({ held: [{ code: DOOM.fire, until: 500 }], up: [DOOM.up] })
    expect(release(held, 900)).toEqual({ held: [], up: [DOOM.up, DOOM.fire] })
  })
})

describe('the screen', () => {
  test('the cabinet is as big as the pane, borders only', () => {
    expect(doomCabinet(60, 28)).toEqual({ tier: 'S', cells: 29, inner: 58, width: 60, screenRows: 25 })
  })

  test('the view sits in the middle of the screen', () => {
    for (const [columns, rows] of [
      [60, 28],
      [120, 30],
      [40, 40],
      [18, 8],
    ] as const) {
      const cabinet = doomCabinet(columns, rows)
      const layout = layoutFor(cabinet)!

      expect(layout.left + layout.view.columns + layout.right).toBe(cabinet.inner)
      expect(layout.above + layout.view.rows + layout.below).toBe(cabinet.screenRows)
      expect(Math.abs(layout.left - layout.right)).toBeLessThanOrEqual(1)
      expect(Math.abs(layout.above - layout.below)).toBeLessThanOrEqual(1)
    }
  })

  test('the borders are as wide as the cabinet, whatever they say', () => {
    for (let columns = 18; columns <= 140; columns++) {
      const cabinet = doomCabinet(columns, 20)
      for (const status of [playing, { ...playing, ammo: undefined }, { ...playing, inLevel: false }, undefined]) {
        for (const isPaused of [false, true]) expect(rowWidth(doomTop(cabinet, status, isPaused))).toBe(columns)
      }
      expect(rowWidth(doomBottom(cabinet))).toBe(columns)
      expect(rowWidth(doomBottom(cabinet, true))).toBe(columns)
    }
  })

  test('in the whole window the bottom border says first how to leave it, and keeps it last', () => {
    const text = (row: ReturnType<typeof doomBottom>) => row.map(one => one.text).join('')
    expect(text(doomBottom(doomCabinet(200, 20), true))).toMatch(/Z EXIT FULL SCREEN · ARROWS MOVE/)
    expect(text(doomBottom(doomCabinet(30, 20), true))).toMatch(/Z EXIT FULL/)
    expect(text(doomBottom(doomCabinet(200, 20)))).not.toMatch(/EXIT FULL/)
  })

  test('the top border says the level and the numbers while a level is played', () => {
    const text = (row: ReturnType<typeof doomTop>) => row.map(one => one.text).join('')
    const wide = doomCabinet(80, 20)

    expect(text(doomTop(wide, playing, false))).toMatch(/FREEDOOM.*E1M3.*HP 87 {2}AR 12 {2}AMMO 40/)
    expect(text(doomTop(wide, { ...playing, ammo: undefined }, false))).toMatch(/AMMO --/)
    expect(text(doomTop(wide, playing, true))).toMatch(/FREEDOOM.*PAUSED/)
    expect(text(doomTop(wide, { ...playing, inLevel: false }, false))).not.toMatch(/HP/)
    // Narrow, the numbers stay and the name goes first.
    expect(text(doomTop(doomCabinet(30, 20), playing, false))).toMatch(/HP 87/)
  })

  test('little health is drawn red', () => {
    const row = doomTop(doomCabinet(80, 20), { ...playing, health: 20 }, false)

    expect(row.find(one => one.text === '20')?.color).toBe(ARCADE.danger)
  })
})
