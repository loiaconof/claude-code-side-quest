import { describe, expect, test } from 'claude-code/testing'

import { ARCADE } from '../hooks/arcade'
import {
  cabinetFor,
  CHROME_ROWS,
  deckRows,
  hint,
  isTooSmall,
  marqueeRows,
  menuScreen,
  messageScreen,
  MIN_COLUMNS,
  MIN_ROWS,
  rowWidth,
  scoresTop,
  screenBottom,
  screenTop,
  seg,
  tooSmallRows,
  tooSmallScreen,
} from '../hooks/cabinet'
import type { Cabinet, DeckKey, MenuGame, Row } from '../hooks/cabinet'

const VERSION = '0.1.0'

/** A row's characters, colors left out. */
const text = (row: Row) => row.map(one => one.text).join('')

const GAMES: MenuGame[] = [
  { id: 'snake', title: 'Snake', blurb: "Eat, grow, don't bite your tail", isReady: true, tag: 'HI 00120', hotkey: '1' },
  { id: 'slot-2', title: 'Game 2', blurb: 'Empty slot', isReady: false, tag: 'SOON', hotkey: '2' },
  { id: 'slot-3', title: 'Game 3', blurb: 'Empty slot', isReady: false, tag: 'SOON', hotkey: '3' },
]

const MENU_KEYS: DeckKey[] = [
  { key: '( )', label: 'MOVE', kind: 'stick' },
  { key: '(1)', label: 'PLAY', kind: 'live' },
  { key: '(2)', label: 'SOON', kind: 'off' },
  { key: '(3)', label: 'SOON', kind: 'off' },
  { key: '[ESC]', label: 'CHAT', kind: 'esc' },
]

const SNAKE_KEYS: DeckKey[] = [
  { key: '( )', label: 'MOVE', kind: 'stick' },
  { key: '(P)', label: 'PAUSE', kind: 'live' },
  { key: '(N)', label: 'NEW', kind: 'live' },
  { key: '(M)', label: 'MENU', kind: 'live', button: 'back' },
  { key: '[ESC]', label: 'CHAT', kind: 'esc' },
]

const menuHints = (cabinet: Cabinet) =>
  cabinet.tier === 'M'
    ? [hint('ESC CHAT')]
    : [hint('ARROWS', '1-3 PLAY', 'ESC CHAT'), hint('1-3 PLAY', 'ESC CHAT'), hint('ESC CHAT')]

const snakeHints = (cabinet: Cabinet) =>
  cabinet.tier === 'M' ? [hint('ESC CHAT')] : [hint('ARROWS MOVE', 'ESC CHAT'), hint('ESC CHAT')]

/** The whole menu, as the pane draws it. */
const menu = (cabinet: Cabinet): Row[] => [
  ...marqueeRows(cabinet),
  screenTop(cabinet, cabinet.tier === 'S' ? 'Side Quest' : 'Select game', VERSION),
  ...menuScreen(cabinet, GAMES),
  cabinet.tier === 'S'
    ? screenBottom(cabinet, hint('ARROWS', '1-3 PLAY', 'ESC CHAT'), hint('1-3 PLAY', 'ESC CHAT'))
    : screenBottom(cabinet),
  ...deckRows(cabinet, MENU_KEYS, menuHints(cabinet), VERSION),
]

/** Snake's cabinet: the pane's rows around the board, the board's two borders. */
const snake = (cabinet: Cabinet, status: Row[] = [hint('P PAUSE', 'N NEW', 'ESC CHAT')]): Row[] => [
  ...marqueeRows(cabinet),
  scoresTop(cabinet, 'Snake', '00080', '00120'),
  screenBottom(cabinet, ...(cabinet.tier === 'S' ? status : [])),
  ...deckRows(cabinet, SNAKE_KEYS, snakeHints(cabinet), VERSION),
]

describe('the cabinet for a pane', () => {
  test('the tier comes from the rows, the richest that leaves the screen 16', () => {
    expect(cabinetFor(40, 21).tier).toBe('S')
    expect(cabinetFor(40, 22).tier).toBe('M')
    expect(cabinetFor(40, 27).tier).toBe('M')
    expect(cabinetFor(40, 28).tier).toBe('L')
    expect(cabinetFor(40, 33).tier).toBe('L')
    expect(cabinetFor(40, 34).tier).toBe('XL')
  })

  test('XL needs room for its logo, else it is L', () => {
    expect(cabinetFor(32, 34).tier).toBe('XL')
    expect(cabinetFor(31, 34).tier).toBe('L')
  })

  test('the screen fits the pane, within bounds, and the walls cost two columns', () => {
    expect(cabinetFor(40, 20)).toEqual({ tier: 'S', cells: 19, inner: 38, width: 40, screenRows: 16 })
    expect(cabinetFor(40, 19).screenRows).toBe(16)
    expect(cabinetFor(40, 18).screenRows).toBe(15)
    expect(cabinetFor(41, 22)).toEqual({ tier: 'M', cells: 19, inner: 38, width: 40, screenRows: 16 })
    expect(cabinetFor(10, 5)).toEqual({ tier: 'S', cells: 8, inner: 16, width: 18, screenRows: 5 })
    expect(cabinetFor(200, 100)).toEqual({ tier: 'XL', cells: 24, inner: 48, width: 50, screenRows: 16 })
  })

  test('every tier spends its chrome rows around the screen', () => {
    for (const rows of [19, 22, 28, 34]) {
      const cabinet = cabinetFor(40, rows)
      const drawn = menu(cabinet)

      expect(drawn).toHaveLength(CHROME_ROWS[cabinet.tier] + cabinet.screenRows)
      expect(drawn.length).toBeLessThanOrEqual(rows)
    }
  })
})

describe('the cabinet at 40 columns, as designed', () => {
  test('S: the borders alone', () => {
    const cabinet = cabinetFor(40, 18)
    const rows = menu(cabinet).map(text)

    expect(rows[0]).toBe('╒═ S I D E   Q U E S T ═══════ V0.1.0 ═╕')
    expect(rows[4]).toBe('│ 1: SNAKE ................. HI 00120  │')
    expect(rows[5]).toBe("│    Eat, grow, don't bite your tail   │")
    expect(rows[6]).toBe('│ 2: GAME 2 .................... SOON  │')
    expect(rows[10]).toBe('│             INSERT COIN              │')
    expect(rows[11]).toBe('│              FREE PLAY               │')
    expect(rows[16]).toBe('╞════ ARROWS · 1-3 PLAY · ESC CHAT ════╡')
    expect(rows[17]).toBe('└──────────────────────────────────────┘')

    expect(snake(cabinet).map(text)).toEqual([
      '╒═ SNAKE ═══ 1UP 00080 ════ HI 00120 ══╕',
      '╞═════ P PAUSE · N NEW · ESC CHAT ═════╡',
      '└─ (M) MENU ────────────────── V0.1.0 ─┘',
    ])
  })

  test('M: a marquee and a one-row deck', () => {
    const cabinet = cabinetFor(40, 22)
    const rows = menu(cabinet).map(text)

    expect(rows.slice(0, 3)).toEqual([
      '┌──────────────────────────────────────┐',
      '│         S I D E   Q U E S T          │',
      '╞═══════ S E L E C T   G A M E ════════╡',
    ])
    expect(rows[7]).toBe('│ 1: SNAKE ................. HI 00120  │')
    expect(rows.slice(19)).toEqual([
      '╞══════════════════════════════════════╡',
      '│  ( ) MOVE   (1) PLAY   (2) (3) SOON  │',
      '└─[|]───── ESC CHAT · V0.1.0 ──────[|]─┘',
    ])

    expect(snake(cabinet).map(text).slice(2)).toEqual([
      '╞═ SNAKE ═══ 1UP 00080 ════ HI 00120 ══╡',
      '╞══════════════════════════════════════╡',
      '│ ( ) MOVE (P) PAUSE (N) NEW (M) MENU  │',
      '└─[|]───── ESC CHAT · V0.1.0 ──────[|]─┘',
    ])
  })

  test('L: two marquee lines, a deck in columns and a coin door', () => {
    const cabinet = cabinetFor(40, 28)
    const rows = menu(cabinet).map(text)

    expect(rows[2]).toBe('│             A R C A D E              │')
    expect(rows.slice(20)).toEqual([
      '╞══════════════════════════════════════╡',
      '│   ( )      (1)   (2)   (3)   [ESC]   │',
      '│  MOVE     PLAY  SOON  SOON    CHAT   │',
      '├──────────────────────────────────────┤',
      '│          ┌─┐           ┌─┐           │',
      '│          │|│  V0.1.0   │|│           │',
      '│          └─┘           └─┘           │',
      '└──── ARROWS · 1-3 PLAY · ESC CHAT ────┘',
    ])

    const game = snake(cabinet).map(text)
    expect(game.slice(5, 7)).toEqual([
      '│   ( )      (P)   (N)   (M)   [ESC]   │',
      '│  MOVE     PAUSE  NEW  MENU    CHAT   │',
    ])
    expect(game[game.length - 1]).toBe('└─────── ARROWS MOVE · ESC CHAT ───────┘')
  })

  test('XL: the tube logo and the joystick on its stick', () => {
    const cabinet = cabinetFor(40, 34)
    const rows = menu(cabinet).map(text)

    expect(rows.slice(1, 8)).toEqual([
      '│       ┌──── ──┬── ┬───┐ ┌────        │',
      '│       └───┐   │   │   │ ├───         │',
      '│       ────┘ ──┴── ┴───┘ └────        │',
      '│                                      │',
      '│    ┌───┐ ┬   ┬ ┌──── ┌──── ──┬──     │',
      '│    │   │ │   │ ├───  └───┐   │       │',
      '│    └──┼┘ └───┘ └──── ────┘   │       │',
    ])
    expect(rows.slice(26, 29)).toEqual([
      '│   ( )                                │',
      '│    │       (1)   (2)   (3)   [ESC]   │',
      '│  MOVE     PLAY  SOON  SOON    CHAT   │',
    ])
  })
})

describe('every row is as wide as the cabinet', () => {
  const statuses: Row[][] = [
    [[seg('PRESS AN ARROW TO START', '#fff')], [seg('ARROW TO START', '#fff')]],
    [[seg('PRESS N TO PLAY AGAIN', '#fff')], [seg('N: NEW GAME', '#fff')]],
    [hint('P PAUSE', 'N NEW', 'ESC CHAT'), hint('P PAUSE', 'ESC CHAT'), hint('P PAUSE')],
  ]

  test('at every width and tier, on every screen', () => {
    for (let columns = 18; columns <= 52; columns++) {
      for (const rows of [5, 12, 19, 21, 22, 27, 28, 33, 34, 40]) {
        const cabinet = cabinetFor(columns, rows)
        const drawn: Row[] = [
          ...menu(cabinet),
          ...statuses.flatMap(status => snake(cabinet, status)),
          screenTop(cabinet, 'Game 2'),
          ...messageScreen(cabinet, [[seg('SNAKE PLAYS IN THE TERMINAL', '#fff')], [seg('COMING SOON', '#fff')]]),
          ...deckRows(cabinet, [SNAKE_KEYS[3]!, SNAKE_KEYS[4]!], snakeHints(cabinet), VERSION),
        ]

        for (const row of drawn) {
          if (rowWidth(row) !== cabinet.width) {
            throw new Error(`${columns}x${rows} (${cabinet.tier}): "${text(row)}" is ${rowWidth(row)}, not ${cabinet.width}`)
          }
        }
        expect(menuScreen(cabinet, GAMES)).toHaveLength(cabinet.screenRows)
      }
    }
  })

  test('narrower, the scores lose the name, then their labels', () => {
    expect(text(scoresTop(cabinetFor(34, 22), 'Snake', '00080', '00120'))).toBe(
      '╞═ 1UP 00080 ═════════ HI 00120 ═╡',
    )
    expect(text(scoresTop(cabinetFor(18, 22), 'Snake', '00080', '00120'))).toBe('╞ 00080 ══ 00120 ╡')
  })

  test('a narrow menu row keeps the name and drops the label of the score', () => {
    const rows = menuScreen(cabinetFor(24, 22), GAMES).map(text)

    expect(rows.some(row => row.startsWith('│ 1: SNAKE ...'))).toBe(true)
    expect(rows.some(row => row.includes('00120') && !row.includes('HI'))).toBe(true)
  })
})

describe('a pane too small for the cabinet', () => {
  test('the cabinet needs 18 columns and 8 rows: the narrowest screen, the shortest, and tier S around it', () => {
    expect([MIN_COLUMNS, MIN_ROWS]).toEqual([18, 8])
    expect(isTooSmall(18, 8)).toBe(false)
    expect(isTooSmall(17, 8)).toBe(true)
    expect(isTooSmall(18, 7)).toBe(true)
    expect(cabinetFor(18, 8)).toMatchObject({ tier: 'S', width: 18, screenRows: 5 })
  })

  test('the screen at the sizes designed', () => {
    expect(tooSmallRows(40, 6, VERSION).map(text)).toEqual([
      '╒═ S I D E   Q U E S T ═══════ V0.1.0 ═╕',
      '│     P A N E   T O O   S M A L L      │',
      '│                                      │',
      '│         NEED 18×8 · NOW 40×6         │',
      '│        MAKE THE WINDOW TALLER        │',
      '└────────────── ESC CHAT ──────────────┘',
    ])
    expect(tooSmallRows(14, 14, VERSION).map(text)).toEqual([
      '╒════════════╕',
      '│            │',
      '│  PANE TOO  │',
      '│   SMALL    │',
      '│            │',
      '│ NEED 18×8  │',
      '│ NOW 14×14  │',
      '│            │',
      '│  MAKE THE  │',
      '│   WINDOW   │',
      '│   WIDER    │',
      '│            │',
      '│            │',
      '└─ ESC CHAT ─┘',
    ])
    expect(tooSmallRows(16, 5, VERSION).map(text)).toEqual([
      '╒══════════════╕',
      '│  TOO SMALL   │',
      '│  NEED 18×8   │',
      '│  ENLARGE IT  │',
      '└── ESC CHAT ──┘',
    ])
    expect(tooSmallRows(40, 3, VERSION).map(text)).toEqual([
      '      P A N E   T O O   S M A L L       ',
      '          NEED 18×8 · NOW 40×3          ',
      '   MAKE THE WINDOW TALLER · ESC CHAT    ',
    ])
    expect(tooSmallRows(30, 1, VERSION).map(text)).toEqual(['    TOO SMALL · NEED 18×8     '])
  })

  test('on a short pane the advice goes before the title shortens', () => {
    expect(tooSmallRows(60, 2, VERSION).map(text).map(row => row.trim())).toEqual([
      'P A N E   T O O   S M A L L',
      'NEED 18×8 · NOW 60×2',
    ])
  })

  test('the missing side is red, the title blinks by its color', () => {
    const now = tooSmallRows(14, 14, VERSION)[6]!
    expect(now.find(one => one.text === '14')?.color).toBe(ARCADE.danger)
    expect(now.find(one => one.text === '×')).toBeDefined()
    expect(tooSmallRows(40, 6, VERSION)[3]!.find(one => one.text === '6')?.color).toBe(ARCADE.danger)
    expect(tooSmallRows(40, 6, VERSION)[3]!.find(one => one.text === '40')?.color).toBe(ARCADE.text)

    const lit = tooSmallRows(40, 6, VERSION, true)[1]!
    const unlit = tooSmallRows(40, 6, VERSION, false)[1]!
    expect(text(unlit)).toBe(text(lit))
    expect(lit.find(one => one.text.includes('P A N E'))?.color).toBe(ARCADE.title)
    expect(unlit.find(one => one.text.includes('P A N E'))?.color).toBe(ARCADE.unlit)
  })

  test('at every size it fills the pane exactly', () => {
    for (let columns = 1; columns <= 60; columns++) {
      for (let rows = 1; rows <= 24; rows++) {
        const drawn = tooSmallRows(columns, rows, VERSION)
        if (drawn.length !== rows || drawn.some(row => rowWidth(row) !== columns)) {
          throw new Error(`${columns}x${rows}: ${drawn.length} rows, widths ${drawn.map(rowWidth).join(',')}`)
        }
      }
    }
    expect(tooSmallRows(0, 5, VERSION)).toEqual([])
  })
})

describe('a game too big for the pane', () => {
  test('the screen says so inside the cabinet, with the size it needs and the pane\'s now', () => {
    const cabinet = cabinetFor(24, 10)
    const screen = tooSmallScreen(cabinet, 24, 10, { columns: 30, rows: 12 }, { full: 'SNAKE TOO LONG', short: 'TOO LONG' })

    expect(screen).toHaveLength(cabinet.screenRows)
    expect(screen.every(row => rowWidth(row) === cabinet.width)).toBe(true)
    expect(screen.map(text).map(row => row.slice(1, -1).trim()).filter(Boolean)).toEqual([
      'SNAKE TOO LONG',
      'NEED 30×12',
      'NOW 24×10',
      'MAKE THE WINDOW',
      'BIGGER',
    ])
  })
})
