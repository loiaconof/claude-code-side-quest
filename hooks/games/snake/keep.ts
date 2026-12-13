// How the hooks module keeps a Snake game for a board drawn anew.
//
// The engine drops a `Client`'s state with the `Client`, and draws one anew
// whenever the pane moves (beside the chat, under it, minimized) or closes and
// opens again: a pane opened again may even show its last drawing first, with
// props meant for the board before. So the game is kept outside the board, one
// for each surface, and handed from board to board:
//
// - A new board claims the game, again and again until it is handed it, and
//   plays nothing before: no step, no key.
// - A claim makes that board the owner and hands it the game kept, if any.
//   The handover names the board, so a drawing meant for another hands it
//   nothing. Only the newest board drawn owns the game.
// - A game is kept from its owner alone: any other board's is refused, and
//   nothing else happens. A board that lost the game plays on, unsaved.
// - An empty keep takes a claim, never a game: a board on its way out cannot
//   bring back a game left for the menu.
//
// The functions are pure, so the rules are tested as sequences of posts
// (tests/keep.test.ts), as the engine may deliver them.

import type { SnakeGame } from './rules'

/** What a claim hands its board: the game kept then, if there was one. */
export type Handover = { readonly to: string; readonly saved?: SnakeGame }

/** The game kept for one surface: who owns it, the game, the last handover. */
export type Keep = {
  readonly owner?: string
  readonly game?: SnakeGame
  readonly handover?: Handover
}

/** A board's claim: it owns the game from now on, and is handed the game kept. */
export function claimed(keep: Keep, by: string): Keep {
  if (keep.owner === by && keep.handover?.to === by) return keep

  return {
    owner: by,
    ...(keep.game ? { game: keep.game } : {}),
    handover: { to: by, ...(keep.game ? { saved: keep.game } : {}) },
  }
}

/** A board's game: kept from the owner, refused from any other. */
export function posted(keep: Keep, by: string, game: SnakeGame): Keep {
  return keep.owner === by ? { ...keep, game } : keep
}

/**
 * What a board takes up from its props: the handover that names it, once.
 * Undefined when there is none for it: it goes on claiming.
 */
export function handedTo(id: string, handover: Handover | undefined): Handover | undefined {
  return handover?.to === id ? handover : undefined
}
