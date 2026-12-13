import { describe, expect, test } from 'claude-code/testing'
import type { ClientKeyEvent } from 'claude-code'

import SnakeBoard from '../hooks/games/snake/board'
import type { BoardProps, SnakeMessage } from '../hooks/games/snake/board'
import type { Handover } from '../hooks/games/snake/keep'
import { heard } from '../hooks/games/snake/keys'
import { newGame } from '../hooks/games/snake/rules'
import type { SnakeGame } from '../hooks/games/snake/rules'

// The board run by hand, on a surface that keeps what it posts: the test kit
// delivers every post at once, so it cannot lose a claim, or a post that a
// later one in the same frame replaces.

const PROPS: BoardProps = {
  best: 0,
  isPaneFocused: true,
  columns: 40,
  rows: 20,
  isCramped: false,
  keys: [],
}
const TICK_MS = 25

type Element = { type: string; props: Record<string, unknown>; children: unknown[] }

/** A surface for one board: its state, clock and keys driven by the test, its posts kept. */
function standIn() {
  let state: unknown
  let clock: (() => void) | undefined
  let onKey: ((event: ClientKeyEvent) => void) | undefined
  const posts: SnakeMessage[] = []
  const element =
    (type: string) =>
    (props: Record<string, unknown> | null, ...children: unknown[]): Element => ({ type, props: props ?? {}, children })
  const surface = {
    elements: { Box: element('Box'), Text: element('Text') },
    get state() {
      return state
    },
    setState(next: unknown) {
      state = next
    },
    columns: 40,
    rows: 20,
    beneath: [],
    isWindowFocused: true,
    isMotionReduced: false,
    every(_ms: number, fn: () => void) {
      clock = fn
      return () => undefined
    },
    onPointer: () => () => undefined,
    onKey(fn: (event: ClientKeyEvent) => void) {
      onKey = fn
      return () => undefined
    },
    post(data: unknown) {
      posts.push(data as SnakeMessage)
    },
  } as unknown as Parameters<typeof SnakeBoard>[1]

  const board = {
    posts,
    draw: (props: BoardProps) => SnakeBoard(props, surface),
    key: (key: string) => onKey?.({ key }),
    advance: (ms: number) => {
      for (let waited = 0; waited < ms; waited += TICK_MS) clock?.()
    },
    game: () => (state as { game: SnakeGame }).game,
    /** The board's id, from its first claim. */
    id: () => posts.find(post => post.type === 'claim')?.by ?? '',
    /** Draws the board with the handover the hooks module answers its claim with. */
    hand: (saved?: SnakeGame, props: BoardProps = PROPS) => {
      const handover: Handover = { to: board.id(), ...(saved ? { saved } : {}) }
      board.draw({ ...props, handover })
    },
  }

  return board
}

describe('the board and the game kept', () => {
  test('a board not handed the game yet plays nothing, and claims it again; handed a kept game, it drops the keys that waited', () => {
    const board = standIn()
    board.draw(PROPS)
    expect(board.posts.map(post => post.type)).toEqual(['claim'])

    // Its claim lost: its own keys and the pane's wait.
    board.key('down')
    board.draw({ ...PROPS, keys: heard([], 'down') })
    board.advance(200)
    expect(board.game().status).toBe('ready')
    expect(board.posts.map(post => post.type)).toEqual(['claim'])

    // It claims again at 250 ms.
    board.advance(50)
    expect(board.posts.map(post => post.type)).toEqual(['claim', 'claim'])

    // Handed a kept game, it takes it up paused: the keys that waited were
    // meant for a game the player did not see. A key now resumes it.
    const saved: SnakeGame = { ...newGame(19, 16, () => 0), score: 3, status: 'playing' }
    const keys = heard([], 'down')
    board.hand(saved, { ...PROPS, keys })
    expect(board.game().score).toBe(3)
    expect(board.game().status).toBe('paused')
    board.draw({ ...PROPS, keys, handover: { to: board.id(), saved } })
    expect(board.game().status).toBe('paused')
    board.key('down')
    expect(board.game().status).toBe('playing')
    expect(board.posts.at(-1)).toMatchObject({ type: 'game', by: board.id() })

    // And it claims no more.
    const count = board.posts.filter(post => post.type === 'claim').length
    board.advance(1000)
    expect(board.posts.filter(post => post.type === 'claim').length).toBe(count)
  })

  test("a board's own keys wait for the handover, as the pane's do", () => {
    const board = standIn()
    board.draw(PROPS)
    board.key('down')
    expect(board.game().status).toBe('ready')
    board.hand()
    expect(board.game().status).toBe('playing')
  })

  test('a board not handed the game within a second plays its own, and claims no more', () => {
    const board = standIn()
    board.draw(PROPS)
    board.key('down')
    board.advance(975)
    expect(board.game().status).toBe('ready')

    board.advance(25)
    board.draw(PROPS)
    expect(board.game().status).toBe('playing')
    const count = board.posts.filter(post => post.type === 'claim').length
    board.advance(1000)
    expect(board.posts.filter(post => post.type === 'claim').length).toBe(count)
  })

  test('a handover that comes after the board gave up waiting still brings the kept game back, paused', () => {
    const board = standIn()
    board.draw(PROPS)
    board.advance(1000)
    board.draw(PROPS)
    board.key('down')
    expect(board.game().status).toBe('playing')

    board.hand({ ...newGame(19, 16, () => 0), score: 7, status: 'playing' })
    expect(board.game().score).toBe(7)
    expect(board.game().status).toBe('paused')
  })

  test('a handover meant for another board hands this one nothing', () => {
    const board = standIn()
    board.draw(PROPS)
    const saved: SnakeGame = { ...newGame(19, 16, () => 0), score: 8 }
    board.draw({ ...PROPS, handover: { to: 'another', saved } })
    board.key('down')
    expect(board.game().score).toBe(0)
    expect(board.game().status).toBe('ready')
  })

  test('N or M pressed as the snake crashes: its post carries the best, even if the finished game is lost', () => {
    for (const key of ['n', 'm']) {
      const board = standIn()
      board.draw(PROPS)
      board.hand({ ...newGame(19, 16, () => 0), score: 5, status: 'paused' })

      board.key('up')
      board.advance(5000)
      expect(board.game().status).toBe('over')
      const score = board.game().score
      expect(score).toBeGreaterThanOrEqual(5)

      // The finished game's post and the key's, in the same frame: the key's
      // replaces it, and alone reaches the hooks module.
      board.key(key)
      const last = board.posts.at(-1)
      expect(last?.type).toBe(key === 'n' ? 'game' : 'menu')
      expect(last?.best).toBe(score)
    }
  })
})
