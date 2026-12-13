// The Snake board: a `Client` surface module. It runs on the drawing thread
// with its own state, clock and keys, so the snake moves and turns without a
// round trip through the hooks module. It reaches the hooks module only by
// `surface.post` (see SnakeMessage). The hooks module keeps the game for a
// board drawn anew (the pane moved beside or under the chat, or closed and
// opened): a new board claims it and plays nothing until its props hand it
// over, then posts each change. The rules are in keep.ts.
//
// Keys reach it two ways. Its own `onKey`, once it holds the focus (a click,
// or on the desktop `$.ui.focus`). And `keys` in its props: on the terminal a
// docked pane hears keys before its `Client` does, so the hooks module passes
// Snake's keys on (see keys.ts).
//
// It draws the cabinet's screen (see ../../cabinet.ts): the scores in the top
// border, the playfield with scanlines between the walls, and what to press in
// the bottom border. The pane draws the rest of the cabinet around it.
//
// When the pane is too small for the cabinet the pane draws nothing else, and
// the board shows the too-small screen in place of the game, which it keeps,
// paused. When the pane changes size the playfield is fitted to it again; a
// snake too long for the new playfield waits, paused, with its screen saying
// so, until the pane grows back or N starts a new game.

import type { ClientModule, ClientSurface } from 'claude-code'

import type { SnakeKeys } from '../../../types'
import { ARCADE, BLINK_MS, center, marquee, scoreText } from '../../arcade'
import {
  CELL_COLUMNS,
  CHROME_ROWS,
  MIN_COLUMNS,
  MIN_ROWS,
  cabinetFor,
  hint,
  scoresTop,
  screenBottom,
  seg,
  tooSmallRows,
  tooSmallScreen,
} from '../../cabinet'
import type { Cabinet, Need, Row } from '../../cabinet'
import { drawRow } from '../../rows'
import { VERSION } from '../../version'
import { handedTo } from './keep'
import type { Handover } from './keep'
import { newestSeq, unseen } from './keys'
import { cells, newGame, pause, points, resize, span, steer, step, stepInterval, togglePause } from './rules'
import type { CellKind, Direction, SnakeGame, SnakeStatus } from './rules'

/** What the pane hands the board. */
export type BoardProps = {
  /** The best score of this session (food eaten), kept by the hooks module. */
  best: number
  /** Whether the pane holds the keyboard. */
  isPaneFocused: boolean
  /** The pane body's size, which the cabinet and the board are fitted to. */
  columns: number
  rows: number
  /** Whether the pane is too small for the cabinet: the board then says so in its place. */
  isCramped: boolean
  /** The newest keys the pane heard for the board; it takes those it has not seen. */
  keys: SnakeKeys
  /** The game kept for this surface, handed to the board that claimed it last. */
  handover?: Handover
}

/**
 * What the board posts to the hooks module: back to the menu, its claim on
 * the game kept, or its game as it is now, to keep. Each carries the best
 * score of the games it finished, so a post replaced in the same frame by a
 * later one loses no best: `surface.post` sends one a frame.
 */
export type SnakeMessage =
  | { type: 'menu'; best: number }
  | { type: 'claim'; by: string; best: number }
  | { type: 'game'; by: string; game: SnakeGame; best: number }

type Local = {
  game: SnakeGame
  /** `isPaneFocused` as last seen, to notice the pane losing the keyboard. */
  isPaneFocused: boolean
  /** The blinking line's phase: lit, or barely. */
  isLit: boolean
  /** The `seq` of the newest pane key taken. */
  keySeq: number
  /** Set once M asked for the menu: the game is posted no more. */
  isLeaving?: boolean
  /** This board's id, which its posts carry. */
  id: string
  /**
   * Whether this board plays: handed the game kept, or waited for it long
   * enough. Till then it claims it, and plays nothing.
   */
  isHanded: boolean
  /** Whether it took up the handover that names it: one that comes late still counts. */
  isTakenUp: boolean
  /**
   * The board's own keys heard before it played, played once it does on a
   * game of its own; dropped when it is handed a kept game, never seen then.
   */
  waiting: string[]
  /** The best score of the games this board finished. */
  best: number
}

/** How often the frame clock ticks; a step takes a few ticks. */
const TICK_MS = 25
/** How often a board not handed the game yet claims it again: a claim can come before the pane draws Snake. */
const CLAIM_MS = 250
/**
 * How long a board waits for the game kept before it plays its own: unsaved,
 * unless it owns the game, as when the pane heard its claim but never drew anew.
 */
const WAIT_MS = 1000
/** The most keys a board keeps while it waits. */
const WAITING_KEYS = 8

const DIRECTION_KEYS: Readonly<Record<string, Direction>> = {
  up: 'up',
  down: 'down',
  left: 'left',
  right: 'right',
  w: 'up',
  s: 'down',
  a: 'left',
  d: 'right',
}

/** The words over the playfield while the snake is not moving. */
const OVERLAY: Readonly<Partial<Record<SnakeStatus, { text: string; color: string }>>> = {
  ready: { text: 'Player 1', color: ARCADE.title },
  paused: { text: 'Paused', color: ARCADE.title },
  over: { text: 'Game over', color: ARCADE.danger },
  won: { text: 'You win!', color: ARCADE.go },
}

/**
 * What the bottom border says while the snake is not moving, longest first:
 * the border takes the first that fits. Playing, it shows the keys in tier S
 * and nothing in the others, whose deck shows them.
 */
const PROMPTS: Readonly<Partial<Record<SnakeStatus, { texts: string[]; color: string; blinks: boolean }>>> = {
  ready: { texts: ['PRESS AN ARROW TO START', 'ARROW TO START'], color: ARCADE.title, blinks: true },
  paused: { texts: ['P OR ARROW TO RESUME', 'P TO RESUME'], color: ARCADE.text, blinks: false },
  over: { texts: ['PRESS N TO CONTINUE', 'N TO CONTINUE'], color: ARCADE.title, blinks: true },
  won: { texts: ['PRESS N TO PLAY AGAIN', 'N: NEW GAME'], color: ARCADE.title, blinks: true },
}

const startGame = (props: BoardProps) => {
  const { cells: width, screenRows: height } = cabinetFor(props.columns, props.rows)

  return newGame(width, height, Math.random)
}

const SnakeBoard: ClientModule<BoardProps, Local> = (props, surface) => {
  const { Box, Text } = surface.elements
  let local = surface.state

  if (local === undefined) {
    local = {
      game: startGame(props),
      isPaneFocused: props.isPaneFocused,
      isLit: true,
      // Keys heard before this board was drawn belong to an earlier one.
      keySeq: newestSeq(props.keys),
      id: Math.random().toString(36).slice(2, 10),
      isHanded: false,
      isTakenUp: false,
      waiting: [],
      best: 0,
    }
    surface.setState(local)
    claim(surface, local)
    startClock(surface)
  } else if (!local.isTakenUp) {
    // The game kept, handed to this board: taken up paused, once, even after
    // the board gave up waiting. A handover that names another board (an
    // older drawing's) hands it nothing. Keys pressed while it waited were
    // meant for a game the player did not see: a kept game drops them.
    const handover = handedTo(local.id, props.handover)
    if (handover?.saved) {
      const game = pause(handover.saved)
      local = { ...local, game, isHanded: true, isTakenUp: true, waiting: [], keySeq: newestSeq(props.keys) }
      surface.setState(local)
    } else if (handover) {
      local = { ...local, isHanded: true, isTakenUp: true }
      surface.setState(local)
    }
  }
  if (local.isPaneFocused !== props.isPaneFocused) {
    // The pane lost the keyboard (Esc, a click on the chat): stop the snake
    // so it does not crash while nobody can steer it.
    const game = props.isPaneFocused ? local.game : pause(local.game)
    local = { ...local, game, isPaneFocused: props.isPaneFocused }
    local = commit(surface, local)
  }

  const { isCramped } = props
  const cabinet = cabinetFor(props.columns, props.rows)
  // A new size: fit the playfield to it. A snake that does not fit waits.
  let isTooLong = false
  if (!isCramped && (local.game.width !== cabinet.cells || local.game.height !== cabinet.screenRows)) {
    const resized = resize(local.game, cabinet.cells, cabinet.screenRows, Math.random)
    isTooLong = resized === undefined
    // Paused, so nobody crashes into a wall that moved. A snake that waits
    // leaves the state as it is: setting it draws again, and it would wait again.
    const game = pause(resized ?? local.game)
    if (game !== local.game) {
      local = { ...local, game }
      local = commit(surface, local)
    }
  } else if (isCramped && local.game.status === 'playing') {
    // The cabinet no longer fits: stop the snake until it does.
    local = { ...local, game: pause(local.game) }
    local = commit(surface, local)
  }

  // While the game cannot be seen, the keys do nothing, but N may start anew.
  // Before the board plays, its keys and the pane's wait.
  const keyFor = (game: SnakeGame, key: string) =>
    isCramped || (isTooLong && key !== 'n') ? undefined : press(game, key, props)

  if (local.isHanded && local.waiting.length > 0) {
    const game = local.waiting.reduce((sum, key) => keyFor(sum, key) ?? sum, local.game)
    local = commit(surface, { ...local, game, waiting: [] })
  }
  const fresh = local.isHanded ? unseen(props.keys, local.keySeq) : []
  if (fresh.length > 0) {
    const game = fresh.reduce((sum, one) => keyFor(sum, one.key) ?? sum, local.game)
    local = { ...local, game, keySeq: newestSeq(fresh) }
    local = commit(surface, local)
  }

  surface.onKey(event => {
    const current = surface.state
    if (!current || event.ctrl || event.meta) return

    if (event.key === 'm') {
      // A post in the same frame would replace this one: post nothing after it.
      surface.setState({ ...current, isLeaving: true })
      surface.post({ type: 'menu', best: current.best } satisfies SnakeMessage)
      return
    }
    if (!current.isHanded) {
      surface.setState({ ...current, waiting: [...current.waiting, event.key].slice(-WAITING_KEYS) })
      return
    }
    const game = keyFor(current.game, event.key)
    if (game) commit(surface, { ...current, game })
  })

  const { game, isLit } = local
  if (isCramped) {
    return (
      <Box flexDirection="column" mono backgroundColor={ARCADE.screen}>
        {tooSmallRows(props.columns, props.rows, VERSION, isLit).map(row => drawRow(Text, row))}
      </Box>
    )
  }

  const scores = scoresTop(
    cabinet,
    'Snake',
    scoreText(points(game.score)),
    scoreText(points(Math.max(props.best, game.score))),
  )
  if (isTooLong) {
    return (
      <Box flexDirection="column" mono backgroundColor={ARCADE.screen}>
        {drawRow(Text, scores)}
        {tooSmallScreen(cabinet, props.columns, props.rows, roomFor(game), TOO_LONG, isLit).map(row =>
          drawRow(Text, row),
        )}
        {drawRow(Text, screenBottom(cabinet, [seg('N TO START OVER', ARCADE.text)], [seg('N: NEW GAME', ARCADE.text)]))}
      </Box>
    )
  }

  const inner = game.width * CELL_COLUMNS
  const overlay = OVERLAY[game.status]
  const overlayRow = Math.max(0, Math.floor(game.height / 2) - 2)
  const wall = <Text color={ARCADE.line}>│</Text>

  return (
    <Box flexDirection="column" mono backgroundColor={ARCADE.screen}>
      {drawRow(Text, scores)}
      {cells(game).map((row, y) => {
        const ground = y % 2 === 0 ? ARCADE.screen : ARCADE.scanline

        return (
          <Text>
            {wall}
            {overlay && y === overlayRow ? (
              <Text color={overlay.color} backgroundColor={ground} bold>
                {center(marquee(overlay.text, inner), inner)}
              </Text>
            ) : (
              runs(row).map(run => drawRun(Text, run, ground, game.status))
            )}
            {wall}
          </Text>
        )
      })}
      {drawRow(Text, bottomBorder(cabinet, game.status, isLit))}
    </Box>
  )
}

export default SnakeBoard

/** What the screen says when the snake in play does not fit the playfield. */
const TOO_LONG = { full: 'SNAKE TOO LONG', short: 'TOO LONG' }

/**
 * The smallest pane the snake in play fits: its span in cells between the
 * walls, and tier S's three border rows around it.
 */
function roomFor(game: SnakeGame): Need {
  const { width, height } = span(game)

  return {
    columns: Math.max(MIN_COLUMNS, width * CELL_COLUMNS + 2),
    rows: Math.max(MIN_ROWS, height + CHROME_ROWS.S),
  }
}

/**
 * Sets the board's state, a finished game's score its best, and posts the
 * game when it changed, for the hooks module to keep (once handed it: before,
 * the board claims it instead). Returns the state set.
 */
function commit(surface: ClientSurface<Local>, next: Local): Local {
  const isChanged = next.game !== surface.state?.game
  const isFinished = next.game.status === 'over' || next.game.status === 'won'
  const kept = isFinished && next.game.score > next.best ? { ...next, best: next.game.score } : next
  surface.setState(kept)
  if (isChanged && kept.isHanded && !kept.isLeaving) {
    surface.post({ type: 'game', by: kept.id, game: kept.game, best: kept.best } satisfies SnakeMessage)
  }

  return kept
}

/** The board's claim on the game kept, posted until it is handed it. */
function claim(surface: ClientSurface<Local>, local: Local) {
  if (!local.isLeaving) surface.post({ type: 'claim', by: local.id, best: local.best } satisfies SnakeMessage)
}

/** The bottom border: what to press now, blinking where it asks for a key. */
function bottomBorder(cabinet: Cabinet, status: SnakeStatus, isLit: boolean): Row {
  const prompt = PROMPTS[status]
  if (prompt) {
    const color = prompt.blinks && !isLit ? ARCADE.unlit : prompt.color

    return screenBottom(cabinet, ...prompt.texts.map(text => [seg(text, color, prompt.blinks)]))
  }
  if (cabinet.tier !== 'S') return screenBottom(cabinet)

  return screenBottom(
    cabinet,
    hint('P PAUSE', 'N NEW', 'ESC CHAT'),
    hint('P PAUSE', 'ESC CHAT'),
    hint('P PAUSE'),
  )
}

/** What a key does to the game, or undefined for a key the board does not use. */
function press(game: SnakeGame, key: string, props: BoardProps): SnakeGame | undefined {
  const direction = DIRECTION_KEYS[key]
  const isFinished = game.status === 'over' || game.status === 'won'

  if (direction) return steer(game, direction)
  if (key === 'p' || key === 'space' || key === ' ') return togglePause(game)
  if (key === 'n' || (key === 'return' && isFinished)) return startGame(props)

  return undefined
}

/** Moves the snake on the frame clock, faster as the score grows; blinks the prompt under it. */
function startClock(surface: ClientSurface<Local>) {
  let waited = 0
  let blinkWaited = 0
  let claimWaited = 0
  let handWaited = 0

  surface.every(TICK_MS, () => {
    const local = surface.state
    if (!local) return

    if (!local.isHanded) {
      // Waited long enough: play this board's own game. Its keys that waited
      // are played as it is drawn.
      handWaited += TICK_MS
      if (handWaited >= WAIT_MS) {
        surface.setState({ ...local, isHanded: true })
        return
      }
      claimWaited += TICK_MS
      if (claimWaited < CLAIM_MS) return
      claimWaited = 0
      claim(surface, local)
      return
    }

    if (local.game.status !== 'playing') {
      waited = 0
      blinkWaited += TICK_MS
      if (blinkWaited < BLINK_MS) return
      blinkWaited = 0
      // Rest lit with nobody looking, or when the viewer asked for less motion.
      const rests = surface.isMotionReduced || !surface.isWindowFocused
      const isLit = rests || !local.isLit
      if (isLit !== local.isLit) commit(surface, { ...local, isLit })
      return
    }
    if (!surface.isWindowFocused) {
      commit(surface, { ...local, game: pause(local.game) })
      return
    }

    waited += TICK_MS
    if (waited < stepInterval(local.game.score)) return
    waited = 0

    commit(surface, { ...local, game: step(local.game, Math.random), isLit: true })
  })
}

type Run = { kind: CellKind; length: number }

/** Neighbouring cells of one kind, merged so a row is a few texts, not dozens. */
function runs(row: readonly CellKind[]): Run[] {
  const merged: Run[] = []
  for (const kind of row) {
    const last = merged[merged.length - 1]
    if (last && last.kind === kind) last.length++
    else merged.push({ kind, length: 1 })
  }

  return merged
}

function drawRun(
  Text: ClientSurface['elements']['Text'],
  run: Run,
  ground: string,
  status: SnakeStatus,
) {
  const blank = ' '.repeat(run.length * CELL_COLUMNS)
  // A crashed snake turns red.
  const isCrashed = status === 'over'

  switch (run.kind) {
    case 'empty':
      return <Text backgroundColor={ground}>{blank}</Text>
    case 'head':
      return <Text backgroundColor={isCrashed ? ARCADE.danger : ARCADE.head}>{blank}</Text>
    case 'body':
      return <Text backgroundColor={isCrashed ? ARCADE.danger : ARCADE.go}>{blank}</Text>
    case 'food':
      return (
        <Text color={ARCADE.accent} backgroundColor={ground} bold>
          {'()'.repeat(run.length)}
        </Text>
      )
  }
}
