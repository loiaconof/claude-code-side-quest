// Stack Dive: the seeded random numbers and the making of a depth. A depth is
// a grid of 3 by 3 rooms joined by corridors, as old dungeon games had them:
// one room to come in by, the boss's room the farthest from it, and one
// treasure room behind a locked door whose key lies in another room.
//
// Everything here is pure: the same seed makes the same depth.

import { DEPTHS, MONSTERS, SCROLLS } from './content'
import type { ItemId, MonsterKind, TrapKind } from './content'
import type { DiveLevel, DivePos, DiveRoom, Loot, Trap } from '../../../types'

export type Pos = DivePos

/**
 * The tiles, one character each: ` ` rock, `#` wall, `.` floor, `=` corridor,
 * `+` door, `%` the treasure room's locked door, `>` the stairs down.
 */
export type Tile = ' ' | '#' | '.' | '=' | '+' | '%' | '>'

export type Room = DiveRoom
export type Level = DiveLevel
export type { Loot, Trap } from '../../../types'

/** A monster as a depth starts it: asleep, where it was put. */
export type Placed = { readonly kind: MonsterKind; readonly x: number; readonly y: number }

export type Depth = {
  readonly level: Level
  readonly hero: Pos
  readonly monsters: readonly Placed[]
  readonly loot: readonly Loot[]
  readonly traps: readonly Trap[]
}

// The level's size, as on the canvas: 38 by 30 tiles, a grid of GRID by GRID
// cells, one room in each, so a room can be bigger than the screen.
const GRID = 3
const CELL_WS = [13, 13, 12] as const
const CELL_HS = [10, 10, 10] as const
export const LEVEL_W = CELL_WS.reduce((sum, one) => sum + one, 0)
export const LEVEL_H = CELL_HS.reduce((sum, one) => sum + one, 0)
const start = (sizes: readonly number[], index: number) => sizes.slice(0, index).reduce((sum, one) => sum + one, 0)

/**
 * Random numbers from a 32-bit state (mulberry32). The state is a plain
 * number, so a run keeps it as JSON and goes on from it.
 */
export class Rng {
  constructor(public state: number) {}

  /** A number in [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0
    let r = Math.imul(this.state ^ (this.state >>> 15), this.state | 1)
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61)

    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }

  /** A whole number in [min, max]. */
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1))
  }

  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length)]!
  }

  shuffle<T>(items: readonly T[]): T[] {
    const out = [...items]
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1))
      ;[out[i], out[j]] = [out[j]!, out[i]!]
    }

    return out
  }
}

export const tileAt = (level: Level, x: number, y: number): Tile =>
  x < 0 || y < 0 || x >= level.width || y >= level.height ? ' ' : (level.tiles[y]![x] as Tile)

export const inRoom = (room: Room, x: number, y: number) =>
  x >= room.x && y >= room.y && x < room.x + room.w && y < room.y + room.h

/** Inside the walls. */
export const inInterior = (room: Room, x: number, y: number) =>
  x > room.x && y > room.y && x < room.x + room.w - 1 && y < room.y + room.h - 1

/** The tiles inside a room's walls. */
export function interior(room: Room): Pos[] {
  const out: Pos[] = []
  for (let y = room.y + 1; y < room.y + room.h - 1; y++) {
    for (let x = room.x + 1; x < room.x + room.w - 1; x++) out.push({ x, y })
  }

  return out
}

/** A room's doors: the door tiles in its walls. */
export function doorsOf(level: Level, room: Room): Pos[] {
  const out: Pos[] = []
  for (let y = room.y; y < room.y + room.h; y++) {
    for (let x = room.x; x < room.x + room.w; x++) {
      const tile = tileAt(level, x, y)
      if ((tile === '+' || tile === '%') && !inInterior(room, x, y)) out.push({ x, y })
    }
  }

  return out
}

/** The room a tile is in, walls and doors included, or -1. */
export function roomAt(level: Level, x: number, y: number): number {
  return level.rooms.findIndex(room => inRoom(room, x, y))
}

type Edge = readonly [number, number]

/** The grid cells next to `cell`, left, right, up, down. */
function neighbours(cell: number): number[] {
  const row = Math.floor(cell / GRID)
  const column = cell % GRID
  const out: number[] = []
  if (column > 0) out.push(cell - 1)
  if (column < GRID - 1) out.push(cell + 1)
  if (row > 0) out.push(cell - GRID)
  if (row < GRID - 1) out.push(cell + GRID)

  return out
}

/** Hops from `from` to every room over `edges`. */
function hops(from: number, edges: readonly Edge[]): number[] {
  const far = Array.from({ length: GRID * GRID }, () => -1)
  far[from] = 0
  const queue = [from]
  while (queue.length > 0) {
    const at = queue.shift()!
    for (const [a, b] of edges) {
      const other = a === at ? b : b === at ? a : -1
      if (other >= 0 && far[other] === -1) {
        far[other] = far[at]! + 1
        queue.push(other)
      }
    }
  }

  return far
}

/** Which rooms join which, and which rooms are which. */
function plan(rng: Rng): { edges: Edge[]; entrance: number; boss: number; treasure: number } {
  for (;;) {
    const entrance = rng.int(0, GRID * GRID - 1)
    // A spanning tree by a random walk from the entrance.
    const edges: Edge[] = []
    const visited = new Set([entrance])
    const stack = [entrance]
    while (stack.length > 0) {
      const at = stack[stack.length - 1]!
      const open = neighbours(at).filter(one => !visited.has(one))
      if (open.length === 0) {
        stack.pop()
        continue
      }
      const next = rng.pick(open)
      visited.add(next)
      edges.push([at, next])
      stack.push(next)
    }

    const degree = (cell: number) => edges.filter(([a, b]) => a === cell || b === cell).length
    const leaves = Array.from({ length: GRID * GRID }, (_, cell) => cell).filter(
      cell => cell !== entrance && degree(cell) === 1,
    )
    if (leaves.length < 2) continue
    const treasure = rng.pick(leaves)

    // A loop or two, never through the treasure room: it keeps its one door.
    const spare: Edge[] = []
    for (let cell = 0; cell < GRID * GRID; cell++) {
      for (const other of neighbours(cell)) {
        if (other < cell || cell === treasure || other === treasure) continue
        if (!edges.some(([a, b]) => (a === cell && b === other) || (a === other && b === cell))) {
          spare.push([cell, other])
        }
      }
    }
    edges.push(...rng.shuffle(spare).slice(0, rng.int(1, 2)))

    // The boss's room is the farthest from the entrance that no other room is
    // reached through: DEADLOCK seals its room, and beating it ends the run,
    // so nothing may lie beyond it, the treasure least of all.
    const far = hops(entrance, edges)
    const isGateway = (cell: number) =>
      hops(entrance, edges.filter(([a, b]) => a !== cell && b !== cell)).some((steps, other) => other !== cell && steps < 0)
    let boss = -1
    for (let cell = 0; cell < GRID * GRID; cell++) {
      if (cell === treasure || cell === entrance || isGateway(cell)) continue
      if (boss < 0 || far[cell]! > far[boss]!) boss = cell
    }
    if (boss < 0) continue

    return { edges, entrance, boss, treasure }
  }
}

/** Makes depth `depth` (1 to 3) from `rng`. */
export function makeDepth(depth: number, rng: Rng): Depth {
  const info = DEPTHS[depth - 1]!
  const { edges, entrance, boss, treasure } = plan(rng)
  const grid: Tile[][] = Array.from({ length: LEVEL_H }, () => Array.from({ length: LEVEL_W }, () => ' ' as Tile))
  const set = (x: number, y: number, tile: Tile) => {
    grid[y]![x] = tile
  }

  // A room in each cell, 8 to 12 tiles across and 6 to 9 down with its walls,
  // as on the canvas; a tile of rock at least on its cell's left and top, so
  // rooms side by side always have rock between them for a corridor.
  const rooms: Room[] = Array.from({ length: GRID * GRID }, (_, cell) => {
    const cellW = CELL_WS[cell % GRID]!
    const cellH = CELL_HS[Math.floor(cell / GRID)]!
    const cellX = start(CELL_WS, cell % GRID)
    const cellY = start(CELL_HS, Math.floor(cell / GRID))
    const w = rng.int(8, cellW - 1)
    const h = rng.int(6, cellH - 1)
    const x = cellX + rng.int(1, cellW - w)
    const y = cellY + rng.int(1, cellH - h)

    return { x, y, w, h }
  })
  for (const room of rooms) {
    for (let y = room.y; y < room.y + room.h; y++) {
      for (let x = room.x; x < room.x + room.w; x++) {
        set(x, y, inInterior(room, x, y) ? '.' : '#')
      }
    }
  }

  const carve = (x: number, y: number) => {
    if (grid[y]![x] === ' ') set(x, y, '=')
  }
  for (const [one, two] of edges) {
    const [a, b] = one < two ? [one, two] : [two, one]
    const ra = rooms[a]!
    const rb = rooms[b]!
    const door = (x: number, y: number) => set(x, y, a === treasure || b === treasure ? '%' : '+')
    if (b === a + 1) {
      // Side by side: out of a's right wall, into b's left wall.
      const ya = rng.int(ra.y + 1, ra.y + ra.h - 2)
      const yb = rng.int(rb.y + 1, rb.y + rb.h - 2)
      const xa = ra.x + ra.w - 1
      const xb = rb.x
      const middle = rng.int(xa + 1, xb - 1)
      door(xa, ya)
      door(xb, yb)
      for (let x = xa + 1; x <= middle; x++) carve(x, ya)
      for (let y = Math.min(ya, yb); y <= Math.max(ya, yb); y++) carve(middle, y)
      for (let x = middle; x < xb; x++) carve(x, yb)
    } else {
      // One above the other: out of a's floor, into b's ceiling.
      const xa = rng.int(ra.x + 1, ra.x + ra.w - 2)
      const xb = rng.int(rb.x + 1, rb.x + rb.w - 2)
      const ya = ra.y + ra.h - 1
      const yb = rb.y
      const middle = rng.int(ya + 1, yb - 1)
      door(xa, ya)
      door(xb, yb)
      for (let y = ya + 1; y <= middle; y++) carve(xa, y)
      for (let x = Math.min(xa, xb); x <= Math.max(xa, xb); x++) carve(x, middle)
      for (let y = middle; y < yb; y++) carve(xb, y)
    }
  }

  // Free tiles to put things on, room by room.
  const taken = new Set<number>()
  const key = (pos: Pos) => pos.y * LEVEL_W + pos.x
  const take = (room: number): Pos => {
    const free = interior(rooms[room]!).filter(pos => !taken.has(key(pos)))
    const pos = rng.pick(free)
    taken.add(key(pos))

    return pos
  }
  const isLast = depth === DEPTHS.length
  const hero = take(entrance)
  const bossAt = take(boss)
  const stairs = isLast ? null : bossAt
  if (stairs) set(stairs.x, stairs.y, '>')

  const others = (avoid: readonly number[]) =>
    Array.from({ length: GRID * GRID }, (_, cell) => cell).filter(cell => !avoid.includes(cell))
  // Rooms with room left for one more thing.
  const roomy = (cells: number[]) =>
    cells.filter(cell => interior(rooms[cell]!).some(pos => !taken.has(key(pos))))

  const monsters: Placed[] = [{ kind: info.boss, ...bossAt }]
  for (const kind of info.monsters) {
    const room = rng.pick(roomy(others([entrance, treasure, boss])))
    monsters.push({ kind, ...take(room) })
  }

  const loot: Loot[] = []
  loot.push({ what: 'key', amount: 0, ...take(rng.pick(roomy(others([entrance, treasure, boss])))) })
  loot.push({ what: rng.pick(info.treasure), amount: 0, ...take(treasure) })
  loot.push({ what: 'bits', amount: rng.int(8, 16), ...take(treasure) })
  for (const item of info.items) {
    const what: ItemId = item === 'scroll' ? rng.pick(SCROLLS) : item
    loot.push({ what, amount: 0, ...take(rng.pick(roomy(others([treasure])))) })
  }
  for (let i = 0; i < info.bits; i++) {
    loot.push({ what: 'bits', amount: rng.int(3, 12), ...take(rng.pick(roomy(others([treasure])))) })
  }

  const traps: Trap[] = []
  const kinds: TrapKind[] = ['segfault', 'jump', 'lock']
  for (let i = 0; i < info.traps; i++) {
    const room = rng.pick(roomy(others([entrance, treasure])))
    traps.push({ kind: rng.pick(kinds), shown: false, ...take(room) })
  }

  const level: Level = {
    width: LEVEL_W,
    height: LEVEL_H,
    tiles: grid.map(row => row.join('')),
    rooms,
    entrance,
    bossRoom: boss,
    treasureRoom: treasure,
    stairs,
  }

  return { level, hero, monsters, loot, traps }
}

/** The boss of depth `depth`. */
export const bossOf = (depth: number): MonsterKind => DEPTHS[depth - 1]!.boss

/** Whether a monster kind is a boss. */
export const isBoss = (kind: MonsterKind) => MONSTERS[kind].isBoss
