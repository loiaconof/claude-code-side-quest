// Snake: the rules of the game, kept apart from the drawing so tests can
// drive them directly. Every function here is pure: it takes a game and
// returns a new one.

export type Direction = 'up' | 'down' | 'left' | 'right'

export type Cell = { readonly x: number; readonly y: number }

/**
 * `ready`: drawn, waiting for the first arrow key. `won`: the snake filled the
 * board and there is no room left for food.
 */
export type SnakeStatus = 'ready' | 'playing' | 'paused' | 'over' | 'won'

export type SnakeGame = {
  /** Board size, in cells. */
  readonly width: number
  readonly height: number
  /** The snake's cells, head first. */
  readonly body: readonly Cell[]
  /** The direction of the last step. */
  readonly heading: Direction
  /** Turns asked for and not taken yet, oldest first, at most two. */
  readonly turns: readonly Direction[]
  /** Where the food is; null once the board is full (null, not undefined: a game crosses as JSON). */
  readonly food: Cell | null
  /** Food eaten in this game. */
  readonly score: number
  readonly status: SnakeStatus
}

/** What a board cell shows. */
export type CellKind = 'empty' | 'head' | 'body' | 'food'

/** A number in [0, 1), as `Math.random` returns. */
export type Random = () => number

const SLOWEST_STEP_MS = 150
const FASTEST_STEP_MS = 75
const SPEED_UP_PER_FOOD_MS = 5

/** What one food is worth on the cabinet's score display. */
export const POINTS_PER_FOOD = 10

/** The points a game's score (food eaten) shows as. */
export function points(score: number) {
  return score * POINTS_PER_FOOD
}

const OPPOSITE: Record<Direction, Direction> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
}

/** How long one step takes: faster as the score grows. */
export function stepInterval(score: number) {
  return Math.max(FASTEST_STEP_MS, SLOWEST_STEP_MS - score * SPEED_UP_PER_FOOD_MS)
}

/** A snake three cells long in the middle of the board, heading right. */
export function newGame(width: number, height: number, random: Random): SnakeGame {
  const y = Math.floor(height / 2)
  const x = Math.floor(width / 2)
  const body = [
    { x, y },
    { x: x - 1, y },
    { x: x - 2, y },
  ]

  return {
    width,
    height,
    body,
    heading: 'right',
    turns: [],
    food: placeFood(width, height, body, random),
    score: 0,
    status: 'ready',
  }
}

/**
 * Queues a turn. A turn back into the snake's own neck, or one the queue
 * already ends with, is ignored.
 */
export function turn(game: SnakeGame, direction: Direction): SnakeGame {
  const last = game.turns[game.turns.length - 1] ?? game.heading
  if (game.turns.length >= 2 || direction === last || direction === OPPOSITE[last]) {
    return game
  }

  return { ...game, turns: [...game.turns, direction] }
}

/** An arrow key: starts or resumes the game, then turns. */
export function steer(game: SnakeGame, direction: Direction): SnakeGame {
  if (game.status === 'over' || game.status === 'won') return game

  return { ...turn(game, direction), status: 'playing' }
}

/** Pauses a running game, resumes a paused one; any other game is left alone. */
export function togglePause(game: SnakeGame): SnakeGame {
  if (game.status === 'playing') return { ...game, status: 'paused' }
  if (game.status === 'paused') return { ...game, status: 'playing' }

  return game
}

/** Pauses a running game; any other game is left alone. */
export function pause(game: SnakeGame): SnakeGame {
  return game.status === 'playing' ? { ...game, status: 'paused' } : game
}

/** Moves the snake one cell: it eats, grows, or crashes. */
export function step(game: SnakeGame, random: Random): SnakeGame {
  if (game.status !== 'playing') return game

  const [next, ...turns] = game.turns
  const heading = next ?? game.heading
  const head = move(game.body[0]!, heading)
  const eats = game.food !== null && isSame(head, game.food)
  // The tail moves out of the way in this same step, unless the snake grows.
  const kept = eats ? game.body : game.body.slice(0, -1)
  const isOffBoard = head.x < 0 || head.y < 0 || head.x >= game.width || head.y >= game.height

  if (isOffBoard || kept.some(cell => isSame(cell, head))) {
    return { ...game, heading, turns, status: 'over' }
  }

  const body = [head, ...kept]
  if (!eats) return { ...game, body, heading, turns }

  const food = placeFood(game.width, game.height, body, random)

  return {
    ...game,
    body,
    heading,
    turns,
    food,
    score: game.score + 1,
    status: food ? 'playing' : 'won',
  }
}

/**
 * The game on a board of another size, as when the pane is resized. A game
 * not started yet starts over at the new size. Otherwise the snake and the
 * food keep their places, moved in as little as it takes to fit, and food
 * that would land outside or on the snake is placed again. Undefined when
 * the snake does not fit (see `span`).
 */
export function resize(game: SnakeGame, width: number, height: number, random: Random): SnakeGame | undefined {
  if (game.width === width && game.height === height) return game
  if (game.status === 'ready') return newGame(width, height, random)

  const { minX, maxX, minY, maxY } = bounds(game.body)
  if (maxX - minX >= width || maxY - minY >= height) return undefined

  // The least shift that brings the snake inside: none where it already is.
  const dx = Math.max(-minX, Math.min(0, width - 1 - maxX))
  const dy = Math.max(-minY, Math.min(0, height - 1 - maxY))
  const body = game.body.map(cell => ({ x: cell.x + dx, y: cell.y + dy }))
  const moved = game.food && { x: game.food.x + dx, y: game.food.y + dy }
  const isFoodKept =
    moved !== null &&
    moved.x >= 0 &&
    moved.y >= 0 &&
    moved.x < width &&
    moved.y < height &&
    !body.some(cell => isSame(cell, moved))
  const food = isFoodKept ? moved : game.status === 'won' ? null : placeFood(width, height, body, random)

  return { ...game, width, height, body, food }
}

/** How many cells across and down the snake spans: the smallest board it fits. */
export function span(game: SnakeGame): { width: number; height: number } {
  const { minX, maxX, minY, maxY } = bounds(game.body)

  return { width: maxX - minX + 1, height: maxY - minY + 1 }
}

function bounds(body: readonly Cell[]) {
  const xs = body.map(cell => cell.x)
  const ys = body.map(cell => cell.y)

  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) }
}

/** The board as rows of cells, top row first. */
export function cells(game: SnakeGame): CellKind[][] {
  const rows: CellKind[][] = Array.from({ length: game.height }, () =>
    Array.from({ length: game.width }, (): CellKind => 'empty'),
  )
  if (game.food) rows[game.food.y]![game.food.x] = 'food'
  game.body.forEach((cell, index) => {
    const row = rows[cell.y]
    if (row) row[cell.x] = index === 0 ? 'head' : 'body'
  })

  return rows
}

function move(cell: Cell, direction: Direction): Cell {
  switch (direction) {
    case 'up':
      return { x: cell.x, y: cell.y - 1 }
    case 'down':
      return { x: cell.x, y: cell.y + 1 }
    case 'left':
      return { x: cell.x - 1, y: cell.y }
    case 'right':
      return { x: cell.x + 1, y: cell.y }
  }
}

function isSame(a: Cell, b: Cell) {
  return a.x === b.x && a.y === b.y
}

/** A free cell picked at random, or null when the board is full. */
function placeFood(
  width: number,
  height: number,
  body: readonly Cell[],
  random: Random,
): Cell | null {
  const taken = new Set(body.map(cell => `${cell.x},${cell.y}`))
  const free: Cell[] = []
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!taken.has(`${x},${y}`)) free.push({ x, y })
    }
  }

  return free[Math.floor(random() * free.length)] ?? null
}
