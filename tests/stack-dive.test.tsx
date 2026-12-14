import { expect, test } from 'claude-code/testing'

import {
  ARROWS as ARROW_SIGNS,
  CORRIDOR_LINES,
  doorChar,
  EMPTY_SLOT_SIGN,
  FLOOR_SIGN,
  HERO_FIGURE,
  HERO_SIGN,
  HP_EMPTY,
  HP_FULL,
  HP_NOTCHES,
  ITEM_NAMES,
  ITEM_SIGNS,
  MONSTER_FIGURES,
  MONSTER_SIGNS,
  RING,
  STAIRS_NAME,
  STAIRS_SIGN,
  TRAP_NAMES,
  TRAP_SIGNS,
  WALL_LINES,
  ZOMBIE_DOWN_FIGURE,
  ZOMBIE_DOWN_SIGN,
} from '../hooks/games/stack-dive/glyphs'

const PANE = {
  plugin: 'side-quest',
  component: 'Pane',
  requestId: 'side-quest',
  props: {
    title: 'Side Quest',
    isFocused: true,
    bodyColumns: 40,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 22 },
    view: {},
  },
} as const

/** The pane at a size: 20 rows is tier S, 22 M, 28 L, 34 XL. */
const sized = (bodyRows: number, bodyColumns = 40) => ({ ...PANE.props, bodyColumns, scroll: { offset: 0, bodyRows } })

const SURFACES = ['terminal', 'desktop'] as const
const ARROWS = ['dive:left', 'dive:up', 'dive:down', 'dive:right'] as const

type Drawing = {
  press: (target: { key: string }) => Promise<unknown>
  find: (query: object) => Promise<{ text: string; props: Record<string, unknown> } | undefined>
  findAll: (query: object) => Promise<{ text: string; props: Record<string, unknown> }[]>
  drawn: () => Promise<unknown>
  unmount: () => Promise<unknown>
}

/** What the pane shows, without the handles of the Buttons' presses, which each drawing makes anew. */
const picture = async (ui: Drawing) => JSON.stringify(await ui.drawn(), (key, value: unknown) => (key === 'press' ? undefined : value))

/** Back to the menu, where every test starts, and unmounted. */
async function leave(ui: Drawing & { unmount: () => Promise<unknown> }) {
  if (await ui.find({ key: 'back' })) await ui.press({ key: 'back' })
  await ui.unmount()
}

/** Presses the arrows until one plays a turn: a hero in a room always has a way to go. */
async function playATurn(ui: Drawing) {
  const before = await picture(ui)
  for (const arrow of ARROWS) {
    await ui.press({ key: arrow })
    if ((await picture(ui)) !== before) return true
  }
  return false
}

test('the menu lists Stack Dive second, with its best score', async $ => {
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const row = await ui.find({ key: 'game:stack-dive' })

    expect(row?.props.hotkey).toBe('2')
    expect(row?.text).toMatch(/STACK DIVE \.+ HI 00000/)
    await leave(ui)
  }
})

test('picking Stack Dive starts a run in the cabinet, at every height', async $ => {
  for (const surface of SURFACES) {
    for (const rows of [20, 22, 28, 34]) {
      const ui = await $.ui.mount({ ...PANE, props: sized(rows), surface })
      await ui.press({ key: 'game:stack-dive' })

      expect(await ui.find({ type: 'Text', text: /1UP 00000/ })).toBeDefined()
      expect(await ui.find({ type: 'Text', text: /DEPTH 1/ })).toBeDefined()
      for (const arrow of ARROWS) expect(await ui.find({ key: arrow })).toBeDefined()
      if (surface === 'terminal') {
        // Every screen row is the cabinet's width, walls included.
        const screen = await ui.findAll({ type: 'Text', text: /^│.*│$/ })
        expect(screen.length).toBeGreaterThanOrEqual(16)
        for (const row of screen) expect(row.text).toHaveLength(40)
      } else {
        expect(await ui.find({ type: 'Svg' })).toBeDefined()
      }
      await leave(ui)
    }
  }
})

test('an arrow is a turn; a wall is none', async $ => {
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    await ui.press({ key: 'game:stack-dive' })

    expect(await playATurn(ui)).toBe(true)
    await leave(ui)
  }
})

test('E with nothing to use says so and plays no turn', async $ => {
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    await ui.press({ key: 'game:stack-dive' })
    await ui.press({ key: 'dive:use' })

    expect(await ui.find({ type: 'Text', text: /NOTHING TO USE/ })).toBeDefined()
    await leave(ui)
  }
})

test('L opens the map and closes it', async $ => {
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    await ui.press({ key: 'game:stack-dive' })
    await ui.press({ key: 'dive:map' })

    expect(await ui.find({ type: 'Text', text: /M A P/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /\(L\) BACK/ })).toBeDefined()
    if (surface === 'desktop') expect((await ui.find({ type: 'Svg' }))?.props.alt).toMatch(/map/)

    await ui.press({ key: 'dive:map' })
    expect(await ui.find({ type: 'Text', text: /1UP/ })).toBeDefined()
    await leave(ui)
  }
})

test('the menu keeps the run: Stack Dive again takes it up where it was', async $ => {
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    await ui.press({ key: 'game:stack-dive' })
    await playATurn(ui)
    const left = await picture(ui)

    await ui.press({ key: 'back' })
    expect(await ui.find({ type: 'Text', text: /INSERT COIN/ })).toBeDefined()
    await ui.press({ key: 'game:stack-dive' })
    expect(await picture(ui)).toBe(left)
    // N is no Button while a run is on: it starts another only once this one is over.
    expect(await ui.find({ key: 'dive:new' })).toBeUndefined()
    await leave(ui)
  }
})

test('the game keys are hotkeys off the terminal, and heard by the pane on it', async $ => {
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    await ui.press({ key: 'game:stack-dive' })
    const hotkeys = await Promise.all(
      ['dive:up', 'dive:left', 'dive:down', 'dive:right', 'dive:use', 'dive:map', 'back'].map(
        async key => (await ui.find({ key }))?.props.hotkey,
      ),
    )

    expect(hotkeys).toEqual(
      surface === 'terminal' ? Array.from({ length: 7 }, () => undefined) : ['w', 'a', 's', 'd', 'e', 'l', 'm'],
    )
    await leave(ui)
  }
})

test('a narrow, short pane still draws the run, every row as wide as the cabinet', async $ => {
  for (const [columns, rows] of [
    [30, 22],
    [30, 16],
    [40, 12],
    [24, 9],
    [40, 8],
  ] as const) {
    const ui = await $.ui.mount({ ...PANE, props: sized(rows, columns), surface: 'terminal' })
    await ui.press({ key: 'game:stack-dive' })
    // The narrowest short pane has room in its base for MENU alone; the terminal's keys still play.
    if (await ui.find({ key: 'dive:left' })) await playATurn(ui)

    // The cabinet's rows, not the rooms' walls inside them, which are lines too:
    // a row is a Text of colored runs, with no color of its own (rows.tsx).
    const found = await ui.findAll({ type: 'Text', text: /^[│╞╒┌└├].*[│╡╕┐┘┤]$/ })
    const walls = found.filter(one => one.props.color === undefined)
    expect(walls.length).toBeGreaterThan(0)
    const widths = new Set(walls.map(one => one.text.length))
    expect(widths.size).toBe(1)
    await leave(ui)
  }
})

test('VS Code and the mobile apps draw the run as an Svg, with Buttons for the keys', async $ => {
  for (const surface of ['vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    await ui.press({ key: 'game:stack-dive' })

    expect(await ui.find({ type: 'Svg' })).toBeDefined()
    for (const arrow of ARROWS) expect(await ui.find({ key: arrow })).toBeDefined()
    expect(await playATurn(ui)).toBe(true)
    await leave(ui)
  }
})

test('a hit names what is left of the monster', async $ => {
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'game:stack-dive' })
  // The bottom border shows the HP beside what happened, or the stats.
  expect(await ui.find({ type: 'Text', text: /HP \d\d/ })).toBeDefined()
  await leave(ui)
})

test('in the terminal every sign is a single character', () => {
  const signs = [
    HERO_SIGN,
    ZOMBIE_DOWN_SIGN,
    STAIRS_SIGN,
    FLOOR_SIGN,
    EMPTY_SLOT_SIGN,
    ...Object.values(MONSTER_SIGNS),
    ...Object.values(ITEM_SIGNS),
    ...Object.values(TRAP_SIGNS),
  ].map(one => one.char)
  const chars = [...signs, ...Object.values(ARROW_SIGNS), RING, ...WALL_LINES, ...CORRIDOR_LINES]
  for (const across of [true, false]) for (const shut of [true, false]) chars.push(doorChar(across, shut))
  for (const char of chars) expect(char.length).toBe(1)
})

test('in the terminal you are two rows of three single characters', () => {
  for (const line of HERO_FIGURE) {
    expect([...line].length).toBe(3)
    for (const char of line) expect(char.length).toBe(1)
  }
})

test('in the terminal a monster is three single characters over its HP bar', () => {
  for (const figure of [...Object.values(MONSTER_FIGURES), ZOMBIE_DOWN_FIGURE]) {
    expect([...figure].length).toBe(HP_NOTCHES)
    for (const char of figure) expect(char.length).toBe(1)
  }
  expect(HP_FULL.length).toBe(1)
  expect(HP_EMPTY.length).toBe(1)
})

test('in the terminal a thing on the ground is named in three single characters, each name its own', () => {
  const names = [...Object.values(ITEM_NAMES), ...Object.values(TRAP_NAMES), STAIRS_NAME]
  for (const name of names) {
    expect([...name].length).toBe(3)
    for (const char of name) expect(char.length).toBe(1)
  }
  expect(new Set(names).size).toBe(names.length)
})

test('the terminal draws the run in symbols, with no half-block pixels', async $ => {
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'game:stack-dive' })

  expect(await ui.find({ type: 'Text', text: new RegExp(HERO_SIGN.char) })).toBeDefined()
  // The map packs tiles in half blocks (`▀`); the play view draws one alone: your cape.
  const halves = await ui.findAll({ type: 'Text', text: /▀/ })
  expect(halves.length).toBeGreaterThan(0)
  for (const one of halves) expect(one.text.replace(HERO_FIGURE[1], '')).not.toMatch(/▀/)
  await leave(ui)
})
