// Stack Dive: what the game is made of. Monsters, items, traps and what each
// depth holds, as plain tables the rules read. The numbers are a first
// balance, meant to be tuned by playing.

import type { ItemId, MonsterKind, TrapKind } from '../../../types'

export type { ItemId, MonsterKind, TrapKind } from '../../../types'

export type MonsterInfo = {
  /** As the screen names it, in capitals. */
  readonly name: string
  readonly hp: number
  readonly attack: number
  /** Experience the hero gains for beating it. */
  readonly xp: number
  /** Points it is worth. */
  readonly points: number
  readonly isBoss: boolean
}

export const MONSTERS: Readonly<Record<MonsterKind, MonsterInfo>> = {
  // Chases the hero.
  bug: { name: 'BUG', hp: 3, attack: 2, xp: 2, points: 10, isBoss: false },
  // Moves at random; every third turn it jumps two or three tiles.
  glitch: { name: 'GLITCH', hp: 2, attack: 1, xp: 1, points: 10, isBoss: false },
  // Chases the hero through walls.
  null: { name: 'NULL', hp: 4, attack: 2, xp: 3, points: 20, isBoss: false },
  // Beaten, it lies down for three turns and gets up whole, unless hit again.
  zombie: { name: 'ZOMBIE', hp: 4, attack: 2, xp: 3, points: 20, isBoss: false },
  // What LEAK leaves behind: worth nothing, so it cannot be farmed.
  drop: { name: 'DROP', hp: 1, attack: 1, xp: 0, points: 0, isBoss: false },
  // Boss of depth 1: leaves a drop every third turn.
  leak: { name: 'LEAK', hp: 14, attack: 3, xp: 8, points: 100, isBoss: true },
  // Boss of depth 2: two moves a turn, at most one hit.
  race: { name: 'RACE', hp: 16, attack: 4, xp: 10, points: 200, isBoss: true },
  // Boss of depth 3: seals its room, and every fourth turn freezes the hero.
  deadlock: { name: 'DEADLOCK', hp: 28, attack: 5, xp: 0, points: 300, isBoss: true },
}

/** What each depth below the first adds to a monster that is not a boss or a drop. */
export const DEPTH_HP = 2
export const DEPTH_ATTACK = 1

const grows = (kind: MonsterKind) => !MONSTERS[kind].isBoss && kind !== 'drop'

/** A monster's HP at depth `depth`. */
export const monsterHp = (kind: MonsterKind, depth: number) =>
  MONSTERS[kind].hp + (grows(kind) ? DEPTH_HP * (depth - 1) : 0)

/** A monster's attack at depth `depth`. */
export const monsterAttack = (kind: MonsterKind, depth: number) =>
  MONSTERS[kind].attack + (grows(kind) ? DEPTH_ATTACK * (depth - 1) : 0)

/** Where an item goes: one item a slot, and no bag. */
export type Slot = 'weapon' | 'armor' | 'accessory' | 'key' | 'item'

export const SLOTS: readonly Slot[] = ['weapon', 'armor', 'accessory', 'key', 'item']

export type ItemInfo = {
  readonly name: string
  readonly slot: Slot
  /** Added to the hero's attack (a weapon) or defense (armor). */
  readonly bonus: number
}

export const ITEMS: Readonly<Record<ItemId, ItemInfo>> = {
  fork: { name: 'FORK', slot: 'weapon', bonus: 1 },
  pipe: { name: 'PIPE', slot: 'weapon', bonus: 2 },
  kill9: { name: 'KILL -9', slot: 'weapon', bonus: 3 },
  firewall: { name: 'FIREWALL', slot: 'armor', bonus: 1 },
  sandbox: { name: 'SANDBOX', slot: 'armor', bonus: 2 },
  container: { name: 'CONTAINER', slot: 'armor', bonus: 3 },
  // Shows what monsters do two turns ahead.
  profiler: { name: 'PROFILER', slot: 'accessory', bonus: 0 },
  // DEADLOCK cannot freeze the hero; JUMP and LOCK traps do nothing.
  mutex: { name: 'MUTEX', slot: 'accessory', bonus: 0 },
  // Sight of 3 in corridors, traps in sight shown, rooms seen from their doors.
  map: { name: 'MAP', slot: 'accessory', bonus: 0 },
  key: { name: 'KEY', slot: 'key', bonus: 0 },
  patch: { name: 'PATCH', slot: 'item', bonus: 0 },
  time: { name: 'SCROLL OF TIME', slot: 'item', bonus: 0 },
  fire: { name: 'SCROLL OF FIRE', slot: 'item', bonus: 0 },
  ice: { name: 'SCROLL OF ICE', slot: 'item', bonus: 0 },
  mapping: { name: 'SCROLL OF MAPPING', slot: 'item', bonus: 0 },
  teleport: { name: 'SCROLL OF TELEPORT', slot: 'item', bonus: 0 },
  shield: { name: 'SCROLL OF SHIELD', slot: 'item', bonus: 0 },
  fear: { name: 'SCROLL OF FEAR', slot: 'item', bonus: 0 },
}

export const SCROLLS: readonly ItemId[] = ['time', 'fire', 'ice', 'mapping', 'teleport', 'shield', 'fear']

/** HP a patch gives back. */
export const PATCH_HP = 4
/** Damage the scroll of fire does to each monster in sight. */
export const FIRE_DAMAGE = 3
/** Hits the scroll of shield stops. */
export const SHIELD_HITS = 2
/** Turns the scroll of fear makes monsters flee. */
export const FEAR_TURNS = 3

export const TRAPS: Readonly<Record<TrapKind, { readonly name: string }>> = {
  segfault: { name: 'SEGFAULT' },
  jump: { name: 'JUMP' },
  lock: { name: 'LOCK' },
}

export const SEGFAULT_DAMAGE = 3
export const LOCK_TURNS = 2
/** Turns a beaten zombie lies on the ground. */
export const ZOMBIE_DOWN_TURNS = 3

/** The hero at the start of a run. */
export const HERO_START = { hp: 10, power: 2 } as const
/** Max HP gained at each level. */
export const LEVEL_HP = 3
/** The experience each level needs, from LV 1. */
export const LEVEL_XP: readonly number[] = [0, 6, 15, 28, 45, 66, 90, 120, 155, 195]

export type DepthInfo = {
  /** The function the depth is, as the stack trace names it. */
  readonly name: string
  readonly boss: MonsterKind
  readonly monsters: readonly MonsterKind[]
  /** Items on the floor; `scroll` is a scroll at random. */
  readonly items: readonly (ItemId | 'scroll')[]
  /** What the locked treasure room may hold: one of them. */
  readonly treasure: readonly ItemId[]
  readonly traps: number
  readonly bits: number
}

export const DEPTHS: readonly DepthInfo[] = [
  {
    name: 'main()',
    boss: 'leak',
    monsters: ['bug', 'bug', 'bug', 'glitch', 'glitch', 'glitch'],
    items: ['fork', 'firewall', 'patch', 'patch', 'scroll', 'scroll'],
    treasure: ['profiler', 'mutex', 'map'],
    traps: 2,
    bits: 4,
  },
  {
    name: 'parse()',
    boss: 'race',
    monsters: ['bug', 'bug', 'bug', 'glitch', 'glitch', 'null', 'null'],
    items: ['pipe', 'sandbox', 'patch', 'patch', 'scroll', 'scroll'],
    treasure: ['kill9', 'container'],
    traps: 3,
    bits: 5,
  },
  {
    name: 'eval()',
    boss: 'deadlock',
    monsters: ['bug', 'bug', 'bug', 'glitch', 'null', 'null', 'zombie', 'zombie', 'zombie'],
    items: ['patch', 'patch', 'scroll', 'scroll', 'scroll'],
    treasure: ['kill9', 'container', 'mutex'],
    traps: 4,
    bits: 6,
  },
]

/** Points for reaching a depth past the first, and for winning. */
export const DEPTH_POINTS = 50
export const WIN_POINTS = 500
/** The win's bonus: this many points, less one a turn, down to none. */
export const SPEED_POINTS = 1000
