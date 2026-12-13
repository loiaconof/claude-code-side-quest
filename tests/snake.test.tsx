import { describe, expect, test } from 'claude-code/testing'

import {
  cells,
  newGame,
  points,
  resize,
  span,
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
    expect(full.food).toBeNull()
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

  test('the span of a snake: the smallest board it fits', () => {
    expect(span(game())).toEqual({ width: 3, height: 1 })
    const bent = game({ body: [{ x: 2, y: 5 }, { x: 2, y: 4 }, { x: 3, y: 4 }, { x: 4, y: 4 }] })
    expect(span(bent)).toEqual({ width: 3, height: 2 })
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

/** The smallest pane with room to play: a playfield of 8 cells by 6. */
const SMALL = { ...PANE.props, bodyColumns: 18, scroll: { offset: 0, bodyRows: 9 } }

/**
 * The next cell on a loop through every cell of the 8 by 6 playfield: down
 * the left wall, then up the rows from the bottom, back and forth over the
 * other columns, and along the top row home. A snake on it never crashes,
 * and reaches any food within one lap.
 */
function nextOnLoop({ x, y }: { x: number; y: number }) {
  if (x === 0) return y < 5 ? { x, y: y + 1 } : { x: 1, y }
  if (y === 0) return { x: x - 1, y }
  const isRightwards = (5 - y) % 2 === 0
  if (isRightwards) return x < 7 ? { x: x + 1, y } : { x, y: y - 1 }

  return x > 1 ? { x: x - 1, y } : { x, y: y - 1 }
}

/**
 * Plays the snake around the loop, a step at a time, until it has eaten
 * `food` and its head is in the bottom left corner: then it runs down the
 * whole left wall, six cells tall.
 */
async function growAlongTheLoop(ui: Drawing & { key: (event: { key: string; in: string }) => Promise<unknown>; advance: (ms: number) => Promise<void> }, food: number) {
  let head = { x: 4, y: 3 }
  let heading = 'right'
  let eaten = 0
  // The first arrow starts the game.
  await ui.key({ key: heading, in: BOARD })
  for (let i = 0; i < 400 && !(eaten >= food && head.x === 0 && head.y === 5); i++) {
    const next = nextOnLoop(head)
    const direction = next.x > head.x ? 'right' : next.x < head.x ? 'left' : next.y > head.y ? 'down' : 'up'
    if (direction !== heading) await ui.key({ key: direction, in: BOARD })
    // The board's clock ticks every 25 ms and steps once a step's time has passed.
    await ui.advance(Math.ceil(stepInterval(eaten) / 25) * 25)
    head = next
    heading = direction
    const scores = await onBoard(ui, /^╒.*\d{5}/)
    eaten = Number(scores?.text.match(/\d{5}/)?.[0] ?? 0) / 10
  }
  expect({ eaten: eaten >= food, head }).toEqual({ eaten: true, head: { x: 0, y: 5 } })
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

  test('a pane dragged smaller, then too small, then back keeps the game, paused', async $ => {
    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ ...PANE, surface })
      await ui.press({ key: 'game:snake' })
      await ui.key({ key: 'right', in: BOARD })

      for (const bodyRows of [16, 12, 9, 8, 6]) await ui.redraw({ ...PANE.props, scroll: { offset: 0, bodyRows } })
      expect(await onBoard(ui, /P A N E {3}T O O {3}S M A L L/)).toBeDefined()
      for (const bodyRows of [9, 14, 20]) await ui.redraw({ ...PANE.props, scroll: { offset: 0, bodyRows } })

      expect(await onBoard(ui, /P A U S E D/)).toBeDefined()
      expect(await ui.findAll({ type: 'Text', text: /^│.*│$/, in: BOARD })).toHaveLength(16)
      await leave(ui)
    }
  })

  test('a snake too long for a smaller playfield waits, paused, until the pane grows back or N', async $ => {
    for (const surface of SURFACES) {
      const ui = await $.ui.mount({ ...PANE, surface })
      await ui.press({ key: 'game:snake' })
      // 18 by 9: a playfield of 8 cells by 6, the snake's head at (4, 3).
      await ui.redraw(SMALL)
      await growAlongTheLoop(ui, 3)
      const scores = (await onBoard(ui, /^╒/))?.text

      // Six cells tall down the left wall: a pane one row shorter holds five.
      await ui.redraw({ ...SMALL, scroll: { offset: 0, bodyRows: 8 } })
      expect(await onBoard(ui, /^│ *SNAKE TOO LONG *│$/)).toBeDefined()
      expect(await onBoard(ui, /NEED 18×9/)).toBeDefined()
      for (const key of ['p', 'up', 'space']) await ui.key({ key, in: BOARD })
      await ui.advance(1_000)
      expect(await onBoard(ui, /SNAKE TOO LONG/)).toBeDefined()

      await ui.redraw(SMALL)
      expect(await onBoard(ui, /P A U S E D/)).toBeDefined()
      expect((await onBoard(ui, /^╒/))?.text).toBe(scores)

      await ui.redraw({ ...SMALL, scroll: { offset: 0, bodyRows: 8 } })
      await ui.key({ key: 'n', in: BOARD })
      expect(await onBoard(ui, /SNAKE TOO LONG/)).toBeUndefined()
      expect(await onBoard(ui, /^╒ 00000 /)).toBeDefined()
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

  test('every post carries the best score its board finished: a later post in the frame loses none', async $ => {
    // The best is the session's: each surface starts from the one before.
    for (const [index, surface] of SURFACES.entries()) {
      const ui = await $.ui.mount({ ...PANE, surface })
      await ui.press({ key: 'game:snake' })
      const tens = index * 10
      const hi = (best: number) => new RegExp(`HI ${String(best * 10).padStart(5, '0')}`)

      // N pressed as the snake crashed: the new game's post replaced the
      // finished one's, and carries its best.
      await ui.post({ type: 'game', by: 'other', game: game(), best: tens + 7 }, { in: BOARD })
      expect(await onBoard(ui, hi(tens + 7))).toBeDefined()

      // A lower best leaves it as it is.
      await ui.post({ type: 'game', by: 'other', game: game(), best: tens + 3 }, { in: BOARD })
      expect(await onBoard(ui, hi(tens + 7))).toBeDefined()

      // M pressed as the snake crashed: the menu's post carries it too.
      await ui.post({ type: 'menu', best: tens + 9 }, { in: BOARD })
      expect(await ui.find({ type: 'Text', text: hi(tens + 9) })).toBeDefined()
      await ui.unmount()
    }
  })

  test('a board drawn anew takes up the game the last one left, paused', async $ => {
    for (const surface of SURFACES) {
      // The pane moving beside or under the chat, or closed and opened, draws
      // its board anew: here, a drawing unmounted and mounted again.
      let ui = await $.ui.mount({ ...PANE, surface })
      await ui.press({ key: 'game:snake' })
      await ui.key({ key: 'down', in: BOARD })
      await ui.advance(450)
      // The food is the field's only text; the words PAUSED cover row 6 of 16.
      const field = async () =>
        (await ui.findAll({ type: 'Text', text: /^│.*│$/, in: BOARD }))
          .map(row => row.text)
          .filter((_, y) => y !== 6)
      const before = await field()
      await ui.unmount()

      ui = await $.ui.mount({ ...PANE, surface })
      expect(await onBoard(ui, /P A U S E D/)).toBeDefined()
      expect(await onBoard(ui, /P L A Y E R/)).toBeUndefined()
      expect(await field()).toEqual(before)

      await ui.key({ key: 'p', in: BOARD })
      expect(await onBoard(ui, /P PAUSE/)).toBeDefined()
      await leave(ui)
    }
  })

  test('a game is kept from the board handed it last: one behind is refused, and the board drawn anew takes it up', async $ => {
    for (const surface of SURFACES) {
      let ui = await $.ui.mount({ ...PANE, surface })
      await ui.press({ key: 'game:snake' })
      await ui.key({ key: 'down', in: BOARD })

      // A board drawn from an older drawing, never handed the game: refused.
      await ui.post({ type: 'game', by: 'stale', game: { ...game(), score: 4 }, best: 0 }, { in: BOARD })
      // A board drawn anew claims the game: from then on it owns it, and the
      // board on screen, handed its game long ago, plays on unsaved.
      await ui.post({ type: 'claim', by: 'heir', best: 0 }, { in: BOARD })
      expect(await onBoard(ui, /1UP 00000/)).toBeDefined()
      expect(await onBoard(ui, /P PAUSE/)).toBeDefined()
      await ui.post({ type: 'game', by: 'heir', game: { ...game(), score: 5, status: 'paused' }, best: 0 }, { in: BOARD })
      await ui.key({ key: 'left', in: BOARD })
      await ui.advance(450)

      // The next board drawn is handed the heir's game, paused.
      await ui.unmount()
      ui = await $.ui.mount({ ...PANE, surface })
      expect(await onBoard(ui, /1UP 00050/)).toBeDefined()
      expect(await onBoard(ui, /P A U S E D/)).toBeDefined()
      await leave(ui)
    }
  })

  test("a board's finished game is the best, its score carried by the posts after it", async $ => {
    for (const surface of SURFACES) {
      let ui = await $.ui.mount({ ...PANE, surface })
      await ui.press({ key: 'game:snake' })
      // A board handed a game of 5: the heir's, below.
      await ui.post({ type: 'claim', by: 'heir', best: 0 }, { in: BOARD })
      await ui.post({ type: 'game', by: 'heir', game: { ...game(), score: 5, status: 'paused' }, best: 0 }, { in: BOARD })
      await ui.unmount()
      ui = await $.ui.mount({ ...PANE, surface })

      // Up into the wall, then N at once: the new game's post carries the best.
      await ui.key({ key: 'up', in: BOARD })
      await ui.advance(5000)
      expect(await onBoard(ui, /G A M E {3}O V E R/)).toBeDefined()
      await ui.key({ key: 'n', in: BOARD })
      const scores = (await onBoard(ui, /1UP/))?.text ?? ''
      const [, oneUp, hi] = /1UP (\d{5}).*HI (\d{5})/.exec(scores) ?? []
      expect(Number(hi)).toBeGreaterThanOrEqual(50)
      expect(oneUp).toBe('00000')
      await leave(ui)
    }
  })

  test('a session drawn on the terminal and the desktop plays one game on each', async $ => {
    const terminal = await $.ui.mount({ ...PANE, surface: 'terminal' })
    await terminal.press({ key: 'game:snake' })
    await terminal.key({ key: 'down', in: BOARD })
    await terminal.advance(450)

    // The desktop draws Snake too: a new game of its own, not the terminal's.
    const desktop = await $.ui.mount({ ...PANE, surface: 'desktop' })
    expect(await onBoard(desktop, /P L A Y E R {3}1/)).toBeDefined()
    await desktop.key({ key: 'right', in: BOARD })
    await terminal.advance(300)
    await desktop.redraw(PANE.props)
    await terminal.redraw(PANE.props)
    expect(await onBoard(desktop, /P PAUSE/)).toBeDefined()
    expect(await onBoard(terminal, /P PAUSE/)).toBeDefined()

    await desktop.unmount()
    await leave(terminal)
  })

  test('a game left for the menu is over: Snake again starts a new one', async $ => {
    for (const surface of SURFACES) {
      let ui = await $.ui.mount({ ...PANE, surface })
      await ui.press({ key: 'game:snake' })
      await ui.key({ key: 'down', in: BOARD })
      await ui.advance(450)
      await ui.press({ key: 'back' })
      // The engine drops the board with the menu; the kit keeps it while the
      // drawing lives, so a new drawing stands in for it.
      await ui.unmount()

      ui = await $.ui.mount({ ...PANE, surface })
      await ui.press({ key: 'game:snake' })
      expect(await onBoard(ui, /P L A Y E R {3}1/)).toBeDefined()
      await leave(ui)
    }
  })

  test('m on the board mid-game goes to the menu, and the game is not kept', async $ => {
    for (const surface of SURFACES) {
      let ui = await $.ui.mount({ ...PANE, surface })
      await ui.press({ key: 'game:snake' })
      await ui.key({ key: 'down', in: BOARD })
      await ui.advance(300)
      // The clock goes on stepping while the menu is asked for.
      await ui.key({ key: 'm', in: BOARD })
      await ui.advance(300)
      expect(await ui.find({ type: 'Text', text: /INSERT COIN/ })).toBeDefined()
      await ui.unmount()

      ui = await $.ui.mount({ ...PANE, surface })
      await ui.press({ key: 'game:snake' })
      expect(await onBoard(ui, /P L A Y E R {3}1/)).toBeDefined()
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
