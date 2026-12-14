// Stack Dive: the rules of a run, kept apart from the drawing so tests can
// drive them directly. Every exported function is pure: it takes a run and
// returns a new one. Randomness comes from the run's own seed (level.ts), so
// the same run and the same keys always give the same game.
//
// A turn: the hero acts (moves, attacks by moving into a monster, or uses the
// item), then every monster does what it announced the turn before, then
// each announces its next move. The announcement is stored on the monster
// and done as stored: what the screen shows is what happens.

import {
  DEPTH_POINTS,
  DEPTHS,
  FEAR_TURNS,
  FIRE_DAMAGE,
  HERO_START,
  ITEMS,
  LEVEL_HP,
  LEVEL_XP,
  LOCK_TURNS,
  monsterAttack,
  monsterHp,
  MONSTERS,
  PATCH_HP,
  SEGFAULT_DAMAGE,
  SHIELD_HITS,
  SPEED_POINTS,
  TRAPS,
  WIN_POINTS,
  ZOMBIE_DOWN_TURNS,
} from './content'
import type { ItemId, MonsterKind, Slot } from './content'
import { inInterior, inRoom, interior, makeDepth, Rng, roomAt, doorsOf, tileAt } from './level'
import type { Placed, Pos } from './level'
import type { Monster, Run, RunStatus, Snapshot, Step } from '../../../types'

export type Dir = 'up' | 'down' | 'left' | 'right'
/** What the hero does with a turn. */
export type Action = Dir | 'use'

export const DELTA: Readonly<Record<Dir, Pos>> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
}
/** The order monsters try directions in: fixed, so their choices are too. */
const DIRS: readonly Dir[] = ['up', 'left', 'right', 'down']

export type { Hero, Monster, Run, Snapshot, Step } from '../../../types'
export type Status = RunStatus

const REGEN_START: [number, number, number] = [2, 3, 3]

// Reading a run.

export const heroAttack = (run: Pick<Run, 'hero'>) =>
  run.hero.power + (run.hero.weapon ? ITEMS[run.hero.weapon].bonus : 0)

export const heroDefense = (run: Pick<Run, 'hero'>) => (run.hero.armor ? ITEMS[run.hero.armor].bonus : 0)

/** The damage a monster's hit does to the hero now. */
export const hitDamage = (run: Pick<Run, 'hero' | 'depth'>, kind: MonsterKind) =>
  Math.max(1, monsterAttack(kind, run.depth) - heroDefense(run))

export const monsterAt = (run: Pick<Run, 'monsters'>, x: number, y: number) =>
  run.monsters.findIndex(one => one.x === x && one.y === y)

const index = (run: Pick<Run, 'level'>, x: number, y: number) => y * run.level.width + x

export const isSeen = (run: Pick<Run, 'seen'>, x: number, y: number) => run.seen[y]?.[x] === '1'

const isDoor = (tile: string) => tile === '+' || tile === '%'

/** A door of the boss's room while DEADLOCK keeps it shut. */
function isSealedDoor(run: Run, x: number, y: number) {
  return run.sealed && isDoor(tileAt(run.level, x, y)) && inRoom(run.level.rooms[run.level.bossRoom]!, x, y)
}

/** Whether the hero, or a monster that walks, can stand on a tile. */
export function canWalk(run: Run, x: number, y: number): boolean {
  const tile = tileAt(run.level, x, y)
  if (tile === '%') return run.treasureOpen && !isSealedDoor(run, x, y)

  return (tile === '.' || tile === '=' || tile === '+' || tile === '>') && !isSealedDoor(run, x, y)
}

const inBounds = (run: Run, x: number, y: number) => x >= 0 && y >= 0 && x < run.level.width && y < run.level.height

/** Whether a monster of `kind` can stand on a tile: a null goes through walls. */
const canEnter = (run: Run, kind: MonsterKind, x: number, y: number) =>
  kind === 'null' ? inBounds(run, x, y) : canWalk(run, x, y)

/** The tiles the hero sees now, as indexes (y * width + x). */
export function sight(run: Run): Set<number> {
  const { level, hero } = run
  const out = new Set<number>()
  const add = (x: number, y: number) => {
    if (inBounds(run, x, y)) out.add(index(run, x, y))
  }

  const room = roomAt(level, hero.x, hero.y)
  if (room >= 0) {
    const { x, y, w, h } = level.rooms[room]!
    for (let ty = y; ty < y + h; ty++) for (let tx = x; tx < x + w; tx++) add(tx, ty)
  }

  // Along corridors, as far as `reach` steps.
  const reach = hero.accessory === 'map' ? 3 : 1
  let edge: Pos[] = [{ x: hero.x, y: hero.y }]
  const walked = new Set([index(run, hero.x, hero.y)])
  for (let step = 0; step <= reach; step++) {
    const next: Pos[] = []
    for (const at of edge) {
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) add(at.x + dx, at.y + dy)
      if (step === reach) continue
      for (const dir of DIRS) {
        const x = at.x + DELTA[dir].x
        const y = at.y + DELTA[dir].y
        const tile = tileAt(level, x, y)
        if (walked.has(index(run, x, y)) || !(canWalk(run, x, y) || tile === '%')) continue
        walked.add(index(run, x, y))
        next.push({ x, y })
      }
    }
    edge = next
  }

  return out
}

/** Steps from each tile to the hero, for monsters that walk; -1 where none lead. */
function distances(run: Run): Int32Array {
  const far = new Int32Array(run.level.width * run.level.height).fill(-1)
  far[index(run, run.hero.x, run.hero.y)] = 0
  const queue: Pos[] = [{ x: run.hero.x, y: run.hero.y }]
  for (let head = 0; head < queue.length; head++) {
    const at = queue[head]!
    const here = far[index(run, at.x, at.y)]!
    for (const dir of DIRS) {
      const x = at.x + DELTA[dir].x
      const y = at.y + DELTA[dir].y
      if (!canWalk(run, x, y) || far[index(run, x, y)] !== -1) continue
      far[index(run, x, y)] = here + 1
      queue.push({ x, y })
    }
  }

  return far
}

// Changing a run. A turn works on a copy, a draft, and returns it.

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function draft(run: Run): Run {
  const { level, undo, ...rest } = run

  return { ...clone(rest), level, undo }
}

function snapshot(run: Run): Snapshot {
  const { level: _level, seen: _seen, undo: _undo, mapOpen: _map, ...rest } = run

  return clone(rest)
}

const say = (run: Run, text: string) => {
  run.messages.push(text)
}

function makeMonster(run: Run, rng: Rng, placed: Placed, awake = false): Monster {
  return {
    id: run.nextId++,
    kind: placed.kind,
    x: placed.x,
    y: placed.y,
    hp: monsterHp(placed.kind, run.depth),
    awake,
    down: 0,
    clock: 0,
    fear: 0,
    frozen: 0,
    rolls: [rng.next(), rng.next()],
    intent: [],
    later: [],
  }
}

/** Puts the hero at the start of depth `depth`, made from `rng`. */
function enterDepth(run: Run, rng: Rng, depth: number) {
  const made = makeDepth(depth, rng)
  run.depth = depth
  run.level = made.level
  run.seen = made.level.tiles.map(row => '0'.repeat(row.length))
  run.hero.x = made.hero.x
  run.hero.y = made.hero.y
  run.hero.key = null
  run.hero.stuck = 0
  run.monsters = []
  for (const placed of made.monsters) run.monsters.push(makeMonster(run, rng, placed))
  run.loot = [...made.loot]
  run.traps = [...made.traps]
  run.treasureOpen = false
  run.sealed = false
  run.bossDown = false
}

/** A new run from `seed`, at the door of depth 1. */
export function newRun(seed: number): Run {
  const rng = new Rng(seed >>> 0)
  const run: Run = {
    seed: 0,
    depth: 1,
    turn: 0,
    level: { width: 0, height: 0, tiles: [], rooms: [], entrance: 0, bossRoom: 0, treasureRoom: 0, stairs: null },
    seen: [],
    hero: {
      x: 0,
      y: 0,
      hp: HERO_START.hp,
      maxHp: HERO_START.hp,
      lv: 1,
      xp: 0,
      power: HERO_START.power,
      weapon: null,
      armor: null,
      accessory: null,
      key: null,
      item: null,
      regen: [...REGEN_START],
      shield: 0,
      stuck: 0,
    },
    monsters: [],
    loot: [],
    traps: [],
    treasureOpen: false,
    sealed: false,
    bossDown: false,
    score: 0,
    status: 'playing',
    messages: [],
    killer: null,
    mapOpen: false,
    nextId: 1,
    undo: null,
  }
  enterDepth(run, rng, 1)
  say(run, `DEPTH 1 ${DEPTHS[0]!.name.toUpperCase()}`)
  settle(run)
  run.seed = rng.state

  return run
}

// The hero.

function gainXp(run: Run, xp: number) {
  const hero = run.hero
  hero.xp += xp
  while (hero.lv < LEVEL_XP.length && hero.xp >= LEVEL_XP[hero.lv]!) {
    hero.lv++
    hero.maxHp += LEVEL_HP
    hero.hp = hero.maxHp
    if (hero.lv % 2 === 0) hero.power++
    say(run, `LV ${hero.lv}`)
  }
}

/** Takes `amount` HP from the hero; `by` names what did it, should it be the end. */
function wound(run: Run, amount: number, by: string) {
  const hero = run.hero
  hero.hp = Math.max(0, hero.hp - amount)
  hero.regen = [...REGEN_START]
  if (hero.hp === 0) {
    run.status = 'dead'
    run.killer = by
  }
}

/** A monster beaten for good. */
function kill(run: Run, at: number) {
  const [monster] = run.monsters.splice(at, 1)
  const info = MONSTERS[monster!.kind]
  run.score += info.points
  say(run, `${info.name} FIXED`)
  gainXp(run, info.xp)
  if (!info.isBoss) return

  run.bossDown = true
  if (monster!.kind === 'deadlock') {
    run.sealed = false
    run.status = 'won'
    run.score += WIN_POINTS + Math.max(0, SPEED_POINTS - run.turn)
    say(run, 'STACK CLEAR')
  } else {
    say(run, 'STAIRS OPEN')
  }
}

/** `damage` to the monster at `at`: a zombie falls before it goes. */
function harm(run: Run, at: number, damage: number) {
  const monster = run.monsters[at]!
  if (monster.kind === 'zombie' && monster.down > 0) return kill(run, at)

  monster.hp -= damage
  monster.awake = true
  if (monster.hp > 0) return
  if (monster.kind === 'zombie') {
    monster.hp = 0
    monster.down = ZOMBIE_DOWN_TURNS
    monster.fear = 0
    // Down, it does nothing more this turn; it counts from the next.
    monster.intent = []
    say(run, 'ZOMBIE DOWN')
    return
  }
  kill(run, at)
}

/** A free floor tile to land on (scroll of teleport, JUMP): in the sealed room while DEADLOCK holds it. */
function landing(run: Run, rng: Rng): Pos | undefined {
  const { level } = run
  const rooms = run.sealed
    ? [level.rooms[level.bossRoom]!]
    : level.rooms.filter((_, room) => room !== level.treasureRoom)
  const free = rooms
    .flatMap(interior)
    .filter(
      pos =>
        tileAt(level, pos.x, pos.y) === '.' &&
        !(pos.x === run.hero.x && pos.y === run.hero.y) &&
        monsterAt(run, pos.x, pos.y) < 0 &&
        !run.loot.some(one => one.x === pos.x && one.y === pos.y) &&
        !run.traps.some(one => one.x === pos.x && one.y === pos.y),
    )

  return free.length > 0 ? rng.pick(free) : undefined
}

/** DEADLOCK shuts its room once the hero is inside. */
function checkSeal(run: Run) {
  const room = run.level.rooms[run.level.bossRoom]!
  if (run.depth !== DEPTHS.length || run.bossDown || run.sealed) return
  if (!inInterior(room, run.hero.x, run.hero.y)) return
  run.sealed = true
  say(run, 'DEADLOCK SEALS THE ROOM')
}

function teleport(run: Run, rng: Rng) {
  const to = landing(run, rng)
  if (!to) return
  run.hero.x = to.x
  run.hero.y = to.y
  checkSeal(run)
}

/** What a step onto a new tile does: healing, pickups, traps, stairs. */
function arrive(run: Run, rng: Rng): 'stay' | 'down' {
  const hero = run.hero
  if (hero.hp < hero.maxHp) {
    hero.regen[2]--
    if (hero.regen[2] <= 0) {
      hero.hp++
      const [before, now] = hero.regen
      hero.regen = [now, before + now, before + now]
    }
  }

  const found = run.loot.findIndex(one => one.x === hero.x && one.y === hero.y)
  if (found >= 0) {
    const loot = run.loot[found]!
    if (loot.what === 'bits') {
      run.score += loot.amount
      run.loot.splice(found, 1)
      say(run, `+${loot.amount} BITS`)
    } else {
      const info = ITEMS[loot.what]
      const slot: Slot = info.slot
      const old = hero[slot]
      hero[slot] = loot.what
      if (old) run.loot[found] = { x: hero.x, y: hero.y, what: old, amount: 0 }
      else run.loot.splice(found, 1)
      say(run, info.bonus > 0 ? `${info.name} +${info.bonus}` : info.name)
    }
  }

  const trap = run.traps.find(one => one.x === hero.x && one.y === hero.y)
  if (trap) {
    run.traps = run.traps.map(one => (one === trap ? { ...one, shown: true } : one))
    const name = TRAPS[trap.kind].name
    if (trap.kind === 'segfault') {
      say(run, `${name} -${SEGFAULT_DAMAGE}`)
      wound(run, SEGFAULT_DAMAGE, name)
    } else if (hero.accessory === 'mutex') {
      say(run, `${name} · MUTEX HOLDS`)
    } else if (trap.kind === 'jump') {
      say(run, name)
      teleport(run, rng)
    } else {
      say(run, name)
      hero.stuck = Math.max(hero.stuck, LOCK_TURNS)
    }
  }

  if (tileAt(run.level, hero.x, hero.y) === '>' && run.status === 'playing') {
    if (run.bossDown) return 'down'
    say(run, `${MONSTERS[DEPTHS[run.depth - 1]!.boss].name} HOLDS THE STAIRS`)
  }
  checkSeal(run)

  return 'stay'
}

/** The hero steps or attacks; `blocked` when nothing happens and no turn passes. */
function heroMove(run: Run, dir: Dir, rng: Rng): 'acted' | 'blocked' | 'down' {
  const hero = run.hero
  const x = hero.x + DELTA[dir].x
  const y = hero.y + DELTA[dir].y
  const target = monsterAt(run, x, y)
  if (target >= 0) {
    const { kind } = run.monsters[target]!
    const before = run.monsters.length
    harm(run, target, heroAttack(run))
    const hit = run.monsters[target]
    // Still up: what is left of it, so its HP is known.
    if (run.monsters.length === before && hit?.down === 0) {
      say(run, `HIT ${MONSTERS[kind].name} ${hit.hp}/${monsterHp(kind, run.depth)}`)
    }
    return 'acted'
  }

  if (tileAt(run.level, x, y) === '%' && !run.treasureOpen) {
    if (!hero.key) {
      say(run, 'LOCKED · FIND THE KEY')
      return 'blocked'
    }
    run.treasureOpen = true
    hero.key = null
    say(run, 'UNLOCKED')
  }
  if (isSealedDoor(run, x, y)) {
    say(run, 'SEALED BY DEADLOCK')
    return 'blocked'
  }
  if (!canWalk(run, x, y)) return 'blocked'

  hero.x = x
  hero.y = y

  return arrive(run, rng) === 'down' ? 'down' : 'acted'
}

/** Monsters in sight now, by index. */
const inSight = (run: Run) => {
  const seen = sight(run)
  return run.monsters.flatMap((one, at) => (seen.has(index(run, one.x, one.y)) ? [at] : []))
}

/** Uses the item slot's item; false when there is none. */
function useItem(run: Run, rng: Rng): boolean {
  const hero = run.hero
  const item = hero.item
  if (!item) return false
  hero.item = null
  say(run, ITEMS[item].name)

  switch (item) {
    case 'patch':
      hero.hp = Math.min(hero.maxHp, hero.hp + PATCH_HP)
      break
    case 'fire': {
      // From the last, so indexes stay right as monsters go.
      for (const at of inSight(run).reverse()) harm(run, at, FIRE_DAMAGE)
      break
    }
    case 'ice':
      for (const at of inSight(run)) run.monsters[at]!.frozen = 1
      break
    case 'mapping':
      run.seen = run.level.tiles.map(row => '1'.repeat(row.length))
      run.traps = run.traps.map(one => ({ ...one, shown: true }))
      break
    case 'teleport':
      teleport(run, rng)
      break
    case 'shield':
      hero.shield = SHIELD_HITS
      break
    case 'fear': {
      const far = distances(run)
      for (const at of inSight(run)) {
        const monster = run.monsters[at]!
        if (MONSTERS[monster.kind].isBoss || monster.down > 0) continue
        monster.fear = FEAR_TURNS
        monster.awake = true
        // It flees this very turn.
        monster.intent = think(run, monster, monster, monster.clock, monster.rolls[0], far, blocker(run, monster))
      }
      break
    }
    default:
      break
  }

  return true
}

/** The scroll of time: the run as it was a turn ago, less the scroll. */
function rewind(run: Run): Run {
  const before = run.undo
  if (!before) return { ...run, messages: ['NOTHING TO UNDO'] }

  const back: Run = { ...clone(before), level: run.level, seen: run.seen, undo: null, mapOpen: false }
  const held = before.hero.item === 'time'
  // Picked up in that very turn, the scroll lay on the floor then: it goes, and what it replaced comes back.
  back.hero.item = held ? null : before.hero.item
  if (!held) {
    const at = back.loot.findIndex(one => one.what === 'time' && one.x === run.hero.x && one.y === run.hero.y)
    if (at >= 0) back.loot.splice(at, 1)
  }
  back.messages = ['SCROLL OF TIME · ONE TURN BACK']

  return back
}

// The monsters.

/** Whether a tile is taken for `monster`'s moves: the hero, another monster, or a tile already claimed. */
function blocker(run: Run, monster: Monster, claimed: ReadonlySet<number> = new Set()) {
  return (x: number, y: number) =>
    (x === run.hero.x && y === run.hero.y) ||
    claimed.has(index(run, x, y)) ||
    run.monsters.some(one => one !== monster && one.x === x && one.y === y)
}

const adjacent = (a: Pos, b: Pos) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1

/** One step toward the hero, or away when `away`; undefined where none helps. */
function stepFor(
  run: Run,
  kind: MonsterKind,
  from: Pos,
  far: Int32Array,
  isBlocked: (x: number, y: number) => boolean,
  away = false,
): Pos | undefined {
  const hero = run.hero
  if (kind === 'null') {
    const dx = Math.sign(hero.x - from.x) * (away ? -1 : 1)
    const dy = Math.sign(hero.y - from.y) * (away ? -1 : 1)
    const wide = Math.abs(hero.x - from.x) >= Math.abs(hero.y - from.y)
    const tries: Pos[] = wide
      ? [{ x: from.x + dx, y: from.y }, { x: from.x, y: from.y + dy }]
      : [{ x: from.x, y: from.y + dy }, { x: from.x + dx, y: from.y }]

    return tries.find(
      one =>
        (one.x !== from.x || one.y !== from.y) && inBounds(run, one.x, one.y) && !isBlocked(one.x, one.y),
    )
  }

  const here = far[index(run, from.x, from.y)]!
  let best: Pos | undefined
  let bestFar = here
  for (const dir of DIRS) {
    const x = from.x + DELTA[dir].x
    const y = from.y + DELTA[dir].y
    if (!canWalk(run, x, y) || isBlocked(x, y)) continue
    const there = far[index(run, x, y)]!
    if (there < 0) continue
    const better = away ? there > bestFar : here < 0 || there < bestFar
    if (better) {
      best = { x, y }
      bestFar = there
    }
  }

  return best
}

/** Free tiles a monster of `kind` can step to from `from`. */
function openSteps(run: Run, kind: MonsterKind, from: Pos, isBlocked: (x: number, y: number) => boolean) {
  return DIRS.map(dir => ({ x: from.x + DELTA[dir].x, y: from.y + DELTA[dir].y })).filter(
    one => canEnter(run, kind, one.x, one.y) && !isBlocked(one.x, one.y),
  )
}

/** What `monster`, standing at `from` on its turn `clock`, does with random number `roll`. */
function think(
  run: Run,
  monster: Monster,
  from: Pos,
  clock: number,
  roll: number,
  far: Int32Array,
  isBlocked: (x: number, y: number) => boolean,
): Step[] {
  const hero = { x: run.hero.x, y: run.hero.y }
  const info = MONSTERS[monster.kind]
  if (monster.down > 0) return [{ do: 'rise' }]
  if (!monster.awake) return []

  const hit = (): Step[] => [{ do: 'hit', at: hero }]
  const chase = (at: Pos): Step[] => {
    const to = stepFor(run, monster.kind, at, far, isBlocked)
    return to ? [{ do: 'move', to }] : []
  }

  if (monster.fear > 0 && !info.isBoss) {
    const to = stepFor(run, monster.kind, from, far, isBlocked, true)
    return to ? [{ do: 'move', to }] : []
  }

  switch (monster.kind) {
    case 'glitch': {
      if (adjacent(from, hero)) return hit()
      if (clock % 3 === 2) {
        const landings: Pos[] = []
        for (let dy = -3; dy <= 3; dy++) {
          for (let dx = -3; dx <= 3; dx++) {
            const reach = Math.abs(dx) + Math.abs(dy)
            const x = from.x + dx
            const y = from.y + dy
            if (reach >= 2 && reach <= 3 && canWalk(run, x, y) && !isBlocked(x, y)) landings.push({ x, y })
          }
        }
        if (landings.length > 0) return [{ do: 'jump', to: landings[Math.floor(roll * landings.length)]! }]
      }
      const open = openSteps(run, monster.kind, from, isBlocked)
      return open.length > 0 ? [{ do: 'move', to: open[Math.floor(roll * open.length)]! }] : []
    }
    case 'leak': {
      if (clock % 3 === 2) {
        const open = openSteps(run, 'drop', from, isBlocked)
        if (open.length > 0) return [{ do: 'spawn', at: open[Math.floor(roll * open.length)]! }]
      }
      return adjacent(from, hero) ? hit() : chase(from)
    }
    case 'race': {
      // Two moves, at most one hit.
      const steps: Step[] = []
      let at = from
      for (let move = 0; move < 2; move++) {
        if (adjacent(at, hero)) return [...steps, ...hit()]
        const to = stepFor(run, monster.kind, at, far, (x, y) => isBlocked(x, y) && !(x === from.x && y === from.y))
        if (!to) break
        steps.push({ do: 'move', to })
        at = to
      }
      return steps
    }
    case 'deadlock':
      if (clock % 4 === 3 && run.hero.accessory !== 'mutex') return [{ do: 'freeze' }]
      return adjacent(from, hero) ? hit() : chase(from)
    default:
      return adjacent(from, hero) ? hit() : chase(from)
  }
}

/** Where a monster ends up if it does `steps`. */
function endOf(monster: Monster, steps: readonly Step[]): Pos {
  let at: Pos = { x: monster.x, y: monster.y }
  for (const step of steps) if (step.do === 'move' || step.do === 'jump') at = step.to

  return at
}

/** Every monster announces its next turn, and (PROFILER) the one after. */
function foresee(run: Run) {
  const far = distances(run)
  const claimed = new Set<number>()
  for (const monster of run.monsters) {
    monster.intent = think(run, monster, monster, monster.clock, monster.rolls[0], far, blocker(run, monster, claimed))
    for (const step of monster.intent) {
      if (step.do === 'move' || step.do === 'jump') claimed.add(index(run, step.to.x, step.to.y))
      if (step.do === 'spawn') claimed.add(index(run, step.at.x, step.at.y))
    }
  }

  if (run.hero.accessory !== 'profiler') {
    for (const monster of run.monsters) monster.later = []
    return
  }
  // The turn after, as if the hero stood still: where they will be, and what they mean to do.
  const ends = run.monsters.map(one => endOf(one, one.intent))
  const ahead = run.monsters.map((one, at) => ({
    ...one,
    x: ends[at]!.x,
    y: ends[at]!.y,
    down: Math.max(0, one.down - 1),
    awake: one.awake,
  }))
  const future: Run = { ...run, monsters: ahead }
  run.monsters.forEach((monster, at) => {
    const self = ahead[at]!
    const isBlocked = (x: number, y: number) =>
      (x === run.hero.x && y === run.hero.y) || ahead.some(one => one !== self && one.x === x && one.y === y)
    monster.later =
      monster.down === 1 ? [] : think(future, self, self, monster.clock + 1, monster.rolls[1], far, isBlocked)
  })
}

/** The monsters do what they announced. */
function act(run: Run, rng: Rng) {
  const hero = run.hero
  const isFree = (self: Monster, x: number, y: number) =>
    !(x === hero.x && y === hero.y) && !run.monsters.some(one => one !== self && one.x === x && one.y === y)
  const acting = [...run.monsters]

  for (const monster of acting) {
    if (run.status !== 'playing') break
    if (monster.frozen > 0) {
      monster.frozen--
      continue
    }
    const info = MONSTERS[monster.kind]
    for (const step of monster.intent) {
      if (step.do === 'move' || step.do === 'jump') {
        if (!isFree(monster, step.to.x, step.to.y) || !canEnter(run, monster.kind, step.to.x, step.to.y)) break
        monster.x = step.to.x
        monster.y = step.to.y
      } else if (step.do === 'hit') {
        if (hero.x === step.at.x && hero.y === step.at.y) {
          if (hero.shield > 0) {
            hero.shield--
            say(run, `SHIELD STOPS ${info.name}`)
          } else {
            const damage = hitDamage(run, monster.kind)
            say(run, `${info.name} -${damage}`)
            wound(run, damage, info.name)
          }
        }
        break
      } else if (step.do === 'spawn') {
        if (isFree(monster, step.at.x, step.at.y) && canWalk(run, step.at.x, step.at.y)) {
          run.monsters.push(makeMonster(run, rng, { kind: 'drop', x: step.at.x, y: step.at.y }, true))
        }
      } else if (step.do === 'freeze') {
        if (hero.accessory !== 'mutex') {
          hero.stuck = Math.max(hero.stuck, 1)
          say(run, 'DEADLOCK FREEZES YOU')
        }
      } else if (step.do === 'rise') {
        monster.down--
        if (monster.down === 0) {
          monster.hp = monsterHp(monster.kind, run.depth)
          say(run, 'ZOMBIE GETS UP')
        }
      }
    }
    if (monster.awake) monster.clock++
    if (monster.fear > 0) monster.fear--
    monster.rolls = [monster.rolls[1], rng.next()]
  }
}

/** After a turn: what the hero sees, who wakes, and what every monster means to do next. */
function settle(run: Run) {
  const seen = sight(run)
  const { level } = run
  const rows = run.seen.map(row => row.split(''))
  const mark = (x: number, y: number) => {
    rows[y]![x] = '1'
  }
  for (const at of seen) mark(at % level.width, Math.floor(at / level.width))
  const hasMap = run.hero.accessory === 'map'
  if (hasMap) {
    // A room whose door is in sight is known, wall to wall.
    for (const room of level.rooms) {
      if (!doorsOf(level, room).some(door => seen.has(index(run, door.x, door.y)))) continue
      for (let y = room.y; y < room.y + room.h; y++) for (let x = room.x; x < room.x + room.w; x++) mark(x, y)
    }
    run.traps = run.traps.map(one => (seen.has(index(run, one.x, one.y)) ? { ...one, shown: true } : one))
  }
  run.seen = rows.map(row => row.join(''))
  for (const monster of run.monsters) {
    if (seen.has(index(run, monster.x, monster.y))) monster.awake = true
  }
  foresee(run)
}

/** The run with what the hero sees and what the monsters mean to do worked out again, as a turn's end does. */
export function refresh(run: Run): Run {
  const next = draft(run)
  settle(next)

  return next
}

/**
 * One turn: the hero does `action`, then the monsters. A move into a wall,
 * or a locked door without the key, passes no turn. While the map is open a
 * key closes it and does nothing else.
 */
export function turn(run: Run, action: Action): Run {
  if (run.status !== 'playing') return run
  if (run.mapOpen) return { ...run, mapOpen: false }
  if (action === 'use' && run.hero.item === 'time' && run.hero.stuck === 0) return rewind(run)

  const before = snapshot(run)
  const next = draft(run)
  next.messages = []
  const rng = new Rng(next.seed)

  if (next.hero.stuck > 0) {
    next.hero.stuck--
    say(next, 'STUCK')
  } else if (action === 'use') {
    if (!useItem(next, rng)) return { ...run, messages: ['NOTHING TO USE'] }
  } else {
    const done = heroMove(next, action, rng)
    if (done === 'blocked') return { ...run, messages: next.messages }
    if (done === 'down') {
      enterDepth(next, rng, next.depth + 1)
      next.score += DEPTH_POINTS
      say(next, `DEPTH ${next.depth} ${DEPTHS[next.depth - 1]!.name.toUpperCase()}`)
      settle(next)
      next.turn++
      next.undo = null
      next.seed = rng.state
      return next
    }
  }

  if (next.status === 'playing') act(next, rng)
  settle(next)
  next.turn++
  next.undo = before
  next.seed = rng.state

  return next
}

/** Opens or closes the map: no turn passes. */
export const toggleMap = (run: Run): Run => (run.status === 'playing' ? { ...run, mapOpen: !run.mapOpen } : run)

// What the screen shows of the monsters' plans.

export type Mark =
  | { kind: 'move'; x: number; y: number; dir: Dir; who: MonsterKind; later: boolean }
  | { kind: 'jump' | 'spawn'; x: number; y: number; who: MonsterKind; later: boolean }
  | { kind: 'hit'; x: number; y: number; damage: number; later: boolean }
  | { kind: 'freeze'; x: number; y: number; later: boolean }

const dirOf = (from: Pos, to: Pos): Dir =>
  to.x > from.x ? 'right' : to.x < from.x ? 'left' : to.y > from.y ? 'down' : 'up'

/** The marks of the plans of the monsters in sight: where they go, and what they hit. */
export function marks(run: Run): Mark[] {
  if (run.status !== 'playing') return []
  const seen = sight(run)
  const out: Mark[] = []
  const add = (monster: Monster, steps: readonly Step[], from: Pos, later: boolean) => {
    let at = from
    for (const step of steps) {
      if (step.do === 'move') {
        out.push({ kind: 'move', x: step.to.x, y: step.to.y, dir: dirOf(at, step.to), who: monster.kind, later })
        at = step.to
      } else if (step.do === 'jump') {
        out.push({ kind: 'jump', x: step.to.x, y: step.to.y, who: monster.kind, later })
        at = step.to
      } else if (step.do === 'spawn') {
        out.push({ kind: 'spawn', x: step.at.x, y: step.at.y, who: monster.kind, later })
      } else if (step.do === 'hit') {
        out.push({ kind: 'hit', x: step.at.x, y: step.at.y, damage: hitDamage(run, monster.kind), later })
      } else if (step.do === 'freeze') {
        out.push({ kind: 'freeze', x: run.hero.x, y: run.hero.y, later })
      }
    }
    return at
  }
  for (const monster of run.monsters) {
    if (!seen.has(index(run, monster.x, monster.y)) || monster.frozen > 0) continue
    const end = add(monster, monster.intent, monster, false)
    if (run.hero.accessory === 'profiler') add(monster, monster.later, end, true)
  }

  return out
}

/** The total damage marked on the hero's tile this turn. */
export function threat(run: Run): number {
  return marks(run)
    .filter(one => one.kind === 'hit' && !one.later && one.x === run.hero.x && one.y === run.hero.y)
    .reduce((sum, one) => sum + (one.kind === 'hit' ? one.damage : 0), 0)
}

/** The steps left before the next HP comes back, or undefined at full HP. */
export const nextHeal = (run: Run) => (run.hero.hp < run.hero.maxHp ? run.hero.regen[2] : undefined)

/** Whether a value has the shape of a run: it crosses from the state store. */
export function isRun(value: unknown): value is Run {
  const run = value as Partial<Run> | null
  return (
    typeof run === 'object' &&
    run !== null &&
    typeof run.seed === 'number' &&
    typeof run.depth === 'number' &&
    typeof run.level === 'object' &&
    Array.isArray(run.seen) &&
    typeof run.hero === 'object' &&
    Array.isArray(run.monsters)
  )
}
