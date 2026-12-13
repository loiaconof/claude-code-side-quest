import { describe, expect, test } from 'claude-code/testing'

import {
  cells,
  newGame,
  points,
  resize,
  steer,
  step,
  stepInterval,
  togglePause,
  turn,
} from '../hooks/games/snake/rules'
import type { SnakeGame } from '../hooks/games/snake/rules'
import { heard, KEPT_KEYS, newestSeq, unseen } from '../hooks/games/snake/keys'

/** A "random" source that always gives the same number. */
const always = (value: number) => () => value

/** A 10 by 7 board: the snake at (5,3) (4,3) (3,3) heading right, food at (0,0). */
const game = (changes: Partial<SnakeGame> = {}): SnakeGame => ({
  ...newGame(10, 7, always(0)),
  ...changes,
})

describe('the rules', () => {
  test('a new game: three cells heading right, food off the snake', () => {
    const fresh = game()

    expect(fresh.body).toEqual([
      { x: 5, y: 3 },
      { x: 4, y: 3 },
      { x: 3, y: 3 },
    ])
    expect(fresh.heading).toBe('right')
    expect(fresh.food).toEqual({ x: 0, y: 0 })
    expect(fresh.status).toBe('ready')
  })

  test('the first arrow starts the game, and a step moves one cell', () => {
    const moved = step(steer(game(), 'right'), always(0))

    expect(moved.status).toBe('playing')
    expect(moved.body).toEqual([
      { x: 6, y: 3 },
      { x: 5, y: 3 },
      { x: 4, y: 3 },
    ])
  })

  test('nothing moves until the game starts, nor while paused', () => {
    expect(step(game(), always(0))).toEqual(game())

    const paused = togglePause(steer(game(), 'right'))
    expect(paused.status).toBe('paused')
    expect(step(paused, always(0))).toEqual(paused)
  })

  test('a turn back into the neck is ignored', () => {
    const playing = game({ status: 'playing' })

    expect(turn(playing, 'left')).toBe(playing)
  })

  test('two quick turns are both taken, one a step', () => {
    let playing = steer(steer(game(), 'up'), 'left')
    playing = step(playing, always(0))
    expect(playing.body[0]).toEqual({ x: 5, y: 2 })

    playing = step(playing, always(0))
    expect(playing.body[0]).toEqual({ x: 4, y: 2 })
    expect(playing.heading).toBe('left')
  })

  test('eating grows the snake, scores, and puts food elsewhere', () => {
    const fed = step(game({ food: { x: 6, y: 3 }, status: 'playing' }), always(0))

    expect(fed.body).toHaveLength(4)
    expect(fed.score).toBe(1)
    expect(fed.food).toEqual({ x: 0, y: 0 })
  })

  test('the wall ends the game', () => {
    const atWall = game({
      body: [
        { x: 9, y: 3 },
        { x: 8, y: 3 },
        { x: 7, y: 3 },
      ],
      status: 'playing',
    })

    expect(step(atWall, always(0)).status).toBe('over')
  })

  test('biting the body ends the game', () => {
    const curled = game({
      body: [
        { x: 2, y: 2 },
        { x: 3, y: 2 },
        { x: 3, y: 3 },
        { x: 2, y: 3 },
        { x: 1, y: 3 },
      ],
      heading: 'left',
      turns: ['down'],
      status: 'playing',
    })

    expect(step(curled, always(0)).status).toBe('over')
  })

  test('the cell the tail leaves is free to enter', () => {
    const square = game({
      body: [
        { x: 1, y: 1 },
        { x: 2, y: 1 },
        { x: 2, y: 2 },
        { x: 1, y: 2 },
      ],
      heading: 'left',
      turns: ['down'],
      status: 'playing',
    })

    const moved = step(square, always(0))
    expect(moved.status).toBe('playing')
    expect(moved.body[0]).toEqual({ x: 1, y: 2 })
  })

  test('filling the board wins', () => {
    const almost = game({
      width: 2,
      height: 1,
      body: [{ x: 0, y: 0 }],
      food: { x: 1, y: 0 },
      status: 'playing',
    })

    const full = step(almost, always(0))
    expect(full.status).toBe('won')
    expect(full.food).toBeUndefined()
  })

  test('each food is worth 10 points on the display', () => {
    expect(points(0)).toBe(0)
    expect(points(12)).toBe(120)
  })

  test('the snake speeds up as it eats, to a limit', () => {
    expect(stepInterval(0)).toBe(150)
    expect(stepInterval(5)).toBe(125)
    expect(stepInterval(100)).toBe(75)
  })

  test('cells show the head, the body and the food', () => {
    const rows = cells(game())

    expect(rows).toHaveLength(7)
    expect(rows[0]![0]).toBe('food')
    expect(rows[3]!.slice(3, 6)).toEqual(['body', 'body', 'head'])
  })
})

// The keys the pane passes on (keys.ts). The `ui.key` hook itself is not
// raised by the test kit: a live terminal session checks that path.
describe('the keys the pane passes on', () => {
  test('each key is numbered one past the newest', () => {
    const keys = heard(heard([], 'right'), 'p')

    expect(keys).toEqual([
      { seq: 1, key: 'right' },
      { seq: 2, key: 'p' },
    ])
    expect(newestSeq(keys)).toBe(2)
    expect(newestSeq([])).toBe(0)
  })

  test('only the newest are kept, still numbered on', () => {
    let keys = heard([], 'up')
    for (let i = 0; i < KEPT_KEYS + 3; i++) keys = heard(keys, 'left')

    expect(keys).toHaveLength(KEPT_KEYS)
    expect(newestSeq(keys)).toBe(KEPT_KEYS + 4)
  })

  test('the board takes the keys newer than the last it took', () => {
    const keys = heard(heard(heard([], 'up'), 'left'), 'down')

    expect(unseen(keys, 1).map(one => one.key)).toEqual(['left', 'down'])
    expect(unseen(keys, newestSeq(keys))).toEqual([])
  })
})

describe('a board of another size', () => {
  test('a game not started starts over at the new size', () => {
    expect(resize(game(), 14, 9, always(0))).toEqual(newGame(14, 9, always(0)))
  })

  test('the same size leaves the game as it is', () => {
    const playing = game({ status: 'playing' })
    expect(resize(playing, 10, 7, always(0))).toBe(playing)
  })

  test('a bigger board keeps the snake and the food where they are', () => {
    const playing = game({ status: 'playing', food: { x: 9, y: 6 } })
    const resized = resize(playing, 20, 12, always(0))

    expect(resized).toMatchObject({ width: 20, height: 12, body: playing.body, food: { x: 9, y: 6 }, status: 'playing' })
  })

  test('a smaller board moves the snake in as little as it takes, and places food again where it fell out', () => {
    // The snake is at (5,3) (4,3) (3,3); five columns wide, it moves one left.
    const resized = resize(game({ status: 'paused', food: { x: 9, y: 6 } }), 5, 4, always(0))

    expect(resized?.body).toEqual([
      { x: 4, y: 3 },
      { x: 3, y: 3 },
      { x: 2, y: 3 },
    ])
    expect(resized?.food).toEqual({ x: 0, y: 0 })
    expect(resized?.status).toBe('paused')
  })

  test('a snake wider than the board no longer fits', () => {
    const body = Array.from({ length: 8 }, (_, x) => ({ x: 7 - x, y: 3 }))
    expect(resize(game({ status: 'paused', body }), 6, 7, always(0))).toBeUndefined()
  })
})

const PANE = {
  plugin: 'side-quest',
  component: 'Pane',
  requestId: 'side-quest',
  props: {
    title: 'Side Quest',
    isFocused: true,
    bodyColumns: 40,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

const SURFACES = ['terminal', 'desktop'] as const
const BOARD = 'snake:board'

type Drawing = {
  find: (query: object) => Promise<{ text: string } | undefined>
  findAll: (query: object) => Promise<{ text: string }[]>
  press: (target: { key: string }) => Promise<unknown>
  unmount: () => Promise<void>
}

/** The board's text matching `text`, or undefined. */
const onBoard = (ui: Drawing, text: RegExp) => ui.find({ type: 'Text', text, in: BOARD })

/**
 * Back to the menu, then unmount: the screen is session state, so the next
 * surface of the same test starts from the menu again.
 */
const leave = async (ui: Drawing) => {
  await ui.press({ key: 'back' })
  await ui.unmount()
}

/** The pane at a height: 20 rows is tier S, 22 M, 28 L, 34 XL. */
const atRows = (bodyRows: number) => ({ ...PANE.props, scroll: { offset: 0, bodyRows } })

describe('the pane', () => {
  test('the board is the cabinet\'s screen at every height: scores on top, the prompt below', async $ => {
    for (const surface of SURFACES) {
      for (const rows of [20, 22, 28, 34]) {
        const ui = await $.ui.mount({ ...PANE, props: atRows(rows), surface })
        await ui.press({ key: 'game:snake' })

        expect(await onBoard(ui, /SNAKE .*1UP 00000 .*HI 00000/)).toBeDefined()
        expect(await onBoard(ui, /PRESS AN ARROW TO START/)).toBeDefined()
        // The board's 16 field rows lie between its two borders.
        const fieldRows = await ui.findAll({ type: 'Text', text: /^│.*│$/, in: BOARD })
        expect(fieldRows).toHaveLength(16)
        expect((await ui.find({ key: 'back' }))?.text).toBe(rows < 28 ? '(M) MENU' : '(M)')
        await leave(ui)
      }
    }
  })

  test('playing, the keys are in the bottom border in S and on the deck above it', async $ => {
    for (const surface of SURFACES) {
      for (const rows of [20, 22]) {
        const ui = await $.ui.mount({ ...PANE, props: atRows(rows), surface })
        await ui.press({ key: 'game:snake' })
        await ui.key({ key: 'right', in: BOARD })

        if (rows === 20) {
          expect(await onBoard(ui, /P PAUSE · N NEW · ESC CHAT/)).toBeDefined()
        } else {
          expect(await onBoard(ui, /P PAUSE/)).toBeUndefined()
          expect(await ui.find({ type: 'Text', text: /\(P\) PAUSE/ })).toBeDefined()
        }
        await leave(ui)
      }
    }
  })

  test('too small, the board says so and keeps the game, paused, until the pane grows back', async $ => {
    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ ...PANE, surface })
      await ui.press({ key: 'game:snake' })
      await ui.key({ key: 'right', in: BOARD })

      await ui.redraw({ ...PANE.props, scroll: { offset: 0, bodyRows: 6 } })
      expect(await onBoard(ui, /P A N E {3}T O O {3}S M A L L/)).toBeDefined()
      expect(await onBoard(ui, /NEED 18×8 · NOW 40×6/)).toBeDefined()
      // The pane draws no cabinet around it: no MENU key, no marquee.
      expect(await ui.find({ key: 'back' })).toBeUndefined()
      // Keys do nothing while it cannot be seen.
      await ui.key({ key: 'p', in: BOARD })

      await ui.redraw(PANE.props)
      expect(await onBoard(ui, /P A U S E D/)).toBeDefined()
      expect(await onBoard(ui, /P OR ARROW TO RESUME/)).toBeDefined()
      await leave(ui)
    }
  })

  test('a pane of another size fits the playfield to it, the game kept and paused', async $ => {
    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ ...PANE, surface })
      await ui.press({ key: 'game:snake' })
      await ui.key({ key: 'right', in: BOARD })

      await ui.redraw({ ...PANE.props, bodyColumns: 30 })
      const fieldRows = await ui.findAll({ type: 'Text', text: /^│.*│$/, in: BOARD })
      expect(fieldRows).toHaveLength(16)
      expect(fieldRows.every(row => row.text.length === 30)).toBe(true)
      expect((await onBoard(ui, /1UP/))?.text).toHaveLength(30)
      expect(await onBoard(ui, /P OR ARROW TO RESUME/)).toBeDefined()
      await leave(ui)
    }
  })

  test('picking Snake draws the board', async $ => {
    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ ...PANE, surface })
      await ui.press({ key: 'game:snake' })

      expect(await onBoard(ui, /1UP 00000/)).toBeDefined()
      expect(await onBoard(ui, /TO START/)).toBeDefined()
      expect(await ui.find({ key: 'back' })).toBeDefined()
      await leave(ui)
    }
  })

  test('an arrow starts the snake, and the wall ends the game', async $ => {
    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ ...PANE, surface })
      await ui.press({ key: 'game:snake' })

      await ui.key({ key: 'right', in: BOARD })
      expect(await onBoard(ui, /P PAUSE/)).toBeDefined()

      await ui.advance(10_000)
      expect(await onBoard(ui, /TO CONTINUE/)).toBeDefined()

      await ui.key({ key: 'n', in: BOARD })
      expect(await onBoard(ui, /TO START/)).toBeDefined()
      await leave(ui)
    }
  })

  test('p pauses, and a paused snake stays put', async $ => {
    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ ...PANE, surface })
      await ui.press({ key: 'game:snake' })

      await ui.key({ key: 'right', in: BOARD })
      await ui.key({ key: 'p', in: BOARD })
      await ui.advance(10_000)
      expect(await onBoard(ui, /TO RESUME/)).toBeDefined()

      await ui.key({ key: 'p', in: BOARD })
      expect(await onBoard(ui, /P PAUSE/)).toBeDefined()
      await leave(ui)
    }
  })

  test('the pane losing the keyboard pauses the game', async $ => {
    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ ...PANE, surface })
      await ui.press({ key: 'game:snake' })
      await ui.key({ key: 'right', in: BOARD })

      await ui.redraw({ ...PANE.props, isFocused: false })
      await ui.advance(10_000)
      expect(await onBoard(ui, /TO RESUME/)).toBeDefined()
      await leave(ui)
    }
  })

  test('the window losing focus pauses the game', async $ => {
    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ ...PANE, surface })
      await ui.press({ key: 'game:snake' })
      await ui.key({ key: 'right', in: BOARD })

      await ui.setWindowFocused(false)
      await ui.advance(10_000)
      expect(await onBoard(ui, /TO RESUME/)).toBeDefined()
      await leave(ui)
    }
  })

  test("a finished game's score becomes the best", async $ => {
    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ ...PANE, surface })
      await ui.press({ key: 'game:snake' })

      await ui.post({ type: 'score', score: 7 }, { in: BOARD })
      expect(await onBoard(ui, /HI 00070/)).toBeDefined()

      // A lower score leaves the best as it is.
      await ui.post({ type: 'score', score: 3 }, { in: BOARD })
      expect(await onBoard(ui, /HI 00070/)).toBeDefined()
      await leave(ui)
    }
  })

  test('m on the board, or the Menu button, goes back to the menu', async $ => {
    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ ...PANE, surface })

      await ui.press({ key: 'game:snake' })
      await ui.key({ key: 'm', in: BOARD })
      expect(await ui.find({ type: 'Text', text: /INSERT COIN/ })).toBeDefined()

      await ui.press({ key: 'game:snake' })
      await ui.press({ key: 'back' })
      expect(await ui.find({ type: 'Text', text: /INSERT COIN/ })).toBeDefined()
      await ui.unmount()
    }
  })

  test('where no board can be drawn, the cabinet draws and Snake says where it plays', async $ => {
    for (const surface of ['vscode', 'mobile'] as const) {
      const ui = await $.ui.mount({ ...PANE, surface })
      expect(await ui.find({ type: 'Text', text: /INSERT COIN/ })).toBeDefined()

      await ui.press({ key: 'game:snake' })
      expect(await ui.find({ type: 'Text', text: /PLAYS IN THE TERMINAL/ })).toBeDefined()
      expect((await ui.find({ key: 'back' }))?.props.hotkey).toBe('m')

      await ui.press({ key: 'back' })
      expect(await ui.find({ type: 'Text', text: /INSERT COIN/ })).toBeDefined()
      await ui.unmount()
    }
  })
})
