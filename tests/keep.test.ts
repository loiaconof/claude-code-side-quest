import { describe, expect, test } from 'claude-code/testing'

import { claimed, handedTo, posted } from '../hooks/games/snake/keep'
import type { Keep } from '../hooks/games/snake/keep'
import type { SnakeGame } from '../hooks/games/snake/rules'

/** A game told apart by its score. */
const game = (score: number): SnakeGame => ({
  width: 19,
  height: 16,
  body: [
    { x: 9, y: 8 },
    { x: 8, y: 8 },
    { x: 7, y: 8 },
  ],
  heading: 'right',
  turns: [],
  food: { x: 0, y: 0 },
  score,
  status: 'playing',
})

const EMPTY: Keep = {}

describe('the game kept for a surface', () => {
  test('the first board claims an empty keep: it owns it, handed no game, and its games are kept', () => {
    const keep = claimed(EMPTY, 'a')
    expect(keep).toEqual({ owner: 'a', handover: { to: 'a' }, heard: ['a'] })
    expect(posted(keep, 'a', game(1)).game).toEqual(game(1))
  })

  test('an empty keep takes a claim, never a game', () => {
    expect(posted(EMPTY, 'a', game(1))).toBe(EMPTY)
  })

  test('a board drawn anew is handed the game kept, and the board before is refused from then on', () => {
    // The pane moves: board b is drawn while board a still posts.
    let keep = posted(claimed(EMPTY, 'a'), 'a', game(5))
    keep = claimed(keep, 'b')
    expect(keep.handover).toEqual({ to: 'b', saved: game(5) })

    keep = posted(keep, 'a', game(6))
    expect(keep.game).toEqual(game(5))
    keep = posted(keep, 'b', game(7))
    expect(keep.game).toEqual(game(7))
  })

  test('a drawing meant for another board hands a new one nothing: it claims, and is handed the newest game', () => {
    // A pane opened again shows its last drawing, whose handover named b.
    let keep = posted(claimed(EMPTY, 'b'), 'b', game(3))
    const cached = keep.handover
    keep = posted(keep, 'b', game(9))

    expect(handedTo('c', cached)).toBeUndefined()
    keep = claimed(keep, 'c')
    expect(handedTo('c', keep.handover)?.saved).toEqual(game(9))
  })

  test('a game left for the menu stays gone: a late post is refused, the next board starts afresh', () => {
    // The menu empties the keep; board a was on its way out.
    let keep = posted(EMPTY, 'a', game(8))
    expect(keep).toBe(EMPTY)
    keep = claimed(keep, 'b')
    expect(keep.handover).toEqual({ to: 'b' })
  })

  test('two boards of one surface do not take each other over: the newest owns, the other plays unsaved', () => {
    let keep = posted(claimed(EMPTY, 'one'), 'one', game(2))
    keep = claimed(keep, 'two')
    // The first board was handed its game long ago: this handover is not its own.
    expect(handedTo('one', keep.handover)).toBeUndefined()

    for (const score of [3, 4, 5]) keep = posted(keep, 'one', game(score))
    expect(keep.game).toEqual(game(2))
    keep = posted(keep, 'two', game(10))
    expect(keep.game).toEqual(game(10))
    expect(keep.owner).toBe('two')
  })

  test('an older board never takes the game back: its claim again changes nothing', () => {
    // Board b claimed, then board c, drawn after it, was handed the game; b,
    // not handed it yet, claims again.
    let keep = posted(claimed(EMPTY, 'a'), 'a', game(5))
    keep = claimed(keep, 'b')
    keep = claimed(keep, 'c')
    const handed = keep
    keep = claimed(keep, 'b')
    expect(keep).toBe(handed)
    expect(keep.owner).toBe('c')
    expect(posted(keep, 'c', game(6)).game).toEqual(game(6))
  })

  test('a claim again from the owner changes nothing, even with games kept since its handover', () => {
    // Claims repeat until a board is handed its game; one may arrive late.
    let keep = claimed(EMPTY, 'a')
    keep = posted(keep, 'a', game(4))
    expect(claimed(keep, 'a')).toBe(keep)
  })
})
