import { describe, expect, test } from 'claude-code/testing'

import { LEVEL_XP, monsterAttack, monsterHp, MONSTERS } from '../hooks/games/stack-dive/content'
import type { ItemId, MonsterKind } from '../hooks/games/stack-dive/content'
import { sceneOf, tileBlock } from '../hooks/games/stack-dive/cells'
import { doorsOf, inInterior, inRoom, interior, makeDepth, Rng, roomAt, tileAt } from '../hooks/games/stack-dive/level'
import type { Level, Pos } from '../hooks/games/stack-dive/level'
import {
  canWalk,
  heroAttack,
  marks,
  newRun,
  refresh,
  sight,
  threat,
  toggleMap,
  turn,
} from '../hooks/games/stack-dive/rules'
import type { Action, Dir, Monster, Run } from '../hooks/games/stack-dive/rules'

// A test room: 9 by 7, walls around, the hero in the middle. Everything else
// set by hand, so each rule can be met alone.

const ROOM = ['#########', '#.......#', '#.......#', '#.......#', '#.......#', '#.......#', '#########']

function room(rows: readonly string[] = ROOM): Level {
  return {
    width: rows[0]!.length,
    height: rows.length,
    tiles: rows,
    rooms: [{ x: 0, y: 0, w: rows[0]!.length, h: rows.length }],
    entrance: 0,
    bossRoom: 0,
    treasureRoom: -1,
    stairs: null,
  }
}

function monster(kind: MonsterKind, x: number, y: number, extra: Partial<Monster> = {}): Monster {
  return {
    id: x * 100 + y,
    kind,
    x,
    y,
    hp: MONSTERS[kind].hp,
    awake: true,
    down: 0,
    clock: 0,
    fear: 0,
    frozen: 0,
    rolls: [0, 0],
    intent: [],
    later: [],
    ...extra,
  }
}

/** A run in the test room, the monsters' plans made as a turn's end makes them. */
type Scene = Partial<Omit<Run, 'hero'>> & { hero?: Partial<Run['hero']> }

function scene(parts: Scene = {}): Run {
  const base = newRun(7)
  const level = parts.level ?? room()

  return refresh({
    ...base,
    depth: 1,
    level,
    seen: level.tiles.map(row => '0'.repeat(row.length)),
    monsters: [],
    loot: [],
    traps: [],
    messages: [],
    undo: null,
    ...parts,
    hero: { ...base.hero, x: 4, y: 3, ...parts.hero },
  })
}

/** Two rooms side by side, sharing a wall: the hero in the left one sees nothing of the right. */
const TWO: Level = {
  ...room(['#########', '#...#...#', '#...#...#', '#...#...#', '#########']),
  rooms: [
    { x: 0, y: 0, w: 5, h: 5 },
    { x: 4, y: 0, w: 5, h: 5 },
  ],
}

const at = (run: Run, kind: MonsterKind) => run.monsters.find(one => one.kind === kind)

describe('combat', () => {
  test('the hero hits for its attack: power and weapon', () => {
    const run = scene({ monsters: [monster('null', 5, 3)], hero: { weapon: 'fork' } })
    expect(heroAttack(run)).toBe(3)

    const after = turn(run, 'right')
    expect(at(after, 'null')?.hp).toBe(1)
    expect(after.hero.x).toBe(4)
  })

  test('a monster hits for its attack less the armor, at least 1', () => {
    const run = scene({ monsters: [monster('bug', 5, 3)], hero: { armor: 'firewall' } })
    expect(threat(run)).toBe(1)

    // The hero attacks and stays: the bug's hit lands.
    const after = turn(run, 'right')
    expect(after.hero.hp).toBe(run.hero.hp - 1)
  })

  test('a hit lands on the tile marked: stepping off it dodges', () => {
    const run = scene({ monsters: [monster('bug', 5, 3)] })
    expect(marks(run)).toContainEqual({ kind: 'hit', x: 4, y: 3, damage: 2, later: false })

    const after = turn(run, 'left')
    expect(after.hero.hp).toBe(run.hero.hp)
    expect(after.hero.x).toBe(3)
  })

  test('deeper, monsters have more HP and hit harder; bosses and drops do not grow', () => {
    expect(monsterHp('bug', 3)).toBe(MONSTERS.bug.hp + 4)
    expect(monsterAttack('bug', 2)).toBe(MONSTERS.bug.attack + 1)
    expect(monsterHp('race', 3)).toBe(MONSTERS.race.hp)
    expect(monsterAttack('drop', 3)).toBe(MONSTERS.drop.attack)

    const deep = scene({ depth: 3, monsters: [monster('bug', 5, 3)] })
    expect(threat(deep)).toBe(MONSTERS.bug.attack + 2)
  })

  test('a monster beaten is gone, and pays its points and experience', () => {
    const run = scene({ monsters: [monster('glitch', 5, 3)] })
    const after = turn(run, 'right')

    expect(after.monsters).toHaveLength(0)
    expect(after.score).toBe(MONSTERS.glitch.points)
    expect(after.hero.xp).toBe(MONSTERS.glitch.xp)
  })

  test('the shield stops two hits', () => {
    const run = scene({ monsters: [monster('bug', 5, 3, { hp: 99 })], hero: { shield: 2 } })
    const one = turn(run, 'right')
    const two = turn(one, 'right')
    const three = turn(two, 'right')

    expect(one.hero.hp).toBe(run.hero.hp)
    expect(two.hero.hp).toBe(run.hero.hp)
    expect(three.hero.hp).toBe(run.hero.hp - 2)
  })

  test('at 0 HP the run is over, and says what did it', () => {
    const run = scene({ monsters: [monster('bug', 5, 3, { hp: 99 })], hero: { hp: 2 } })
    const after = turn(run, 'right')

    expect(after.status).toBe('dead')
    expect(after.killer).toBe('BUG')
    expect(turn(after, 'left')).toBe(after)
  })
})

describe('turns', () => {
  test('a move into a wall passes no turn', () => {
    const run = scene({ hero: { x: 1, y: 1 }, monsters: [monster('bug', 5, 3)] })
    const after = turn(run, 'up')

    expect(after.turn).toBe(run.turn)
    expect(after.monsters).toEqual(run.monsters)
  })

  // 20 runs of 60 turns, each played twice: about 3 s here, twice that on a CI runner.
  test('the monsters do what they announced: the same run and key, the same turn', { timeoutMs: 30_000 }, () => {
    for (let seed = 1; seed <= 20; seed++) {
      let run = newRun(seed)
      const keys: Dir[] = ['up', 'right', 'down', 'left']
      for (let step = 0; step < 60 && run.status === 'playing'; step++) {
        const key = keys[(seed * 7 + step * 3) % 4]!
        const next = turn(run, key)
        expect(turn(run, key)).toEqual(next)

        // Each monster ends where its plan took it, or stopped along the way.
        for (const before of run.monsters) {
          const after = next.monsters.find(one => one.id === before.id)
          if (!after || before.frozen > 0) continue
          const path: Pos[] = [{ x: before.x, y: before.y }]
          for (const step of before.intent) if (step.do === 'move' || step.do === 'jump') path.push(step.to)
          expect(path).toContainEqual({ x: after.x, y: after.y })
        }
        run = next
      }
    }
  })

  test('a monster sleeps until the hero sees it', () => {
    const run = scene({ level: TWO, hero: { x: 1, y: 2 }, monsters: [monster('bug', 6, 2, { awake: false })] })
    expect(at(run, 'bug')).toMatchObject({ awake: false, intent: [] })

    const near = scene({ hero: { x: 1, y: 2 }, monsters: [monster('bug', 6, 2, { awake: false })] })
    expect(at(near, 'bug')?.awake).toBe(true)
  })
})

describe('the monsters', () => {
  test('a bug chases the hero', () => {
    const run = scene({ hero: { x: 1, y: 1 }, monsters: [monster('bug', 6, 4)] })
    const after = turn(run, 'right')
    const bug = at(after, 'bug')!

    expect(Math.abs(bug.x - 2) + Math.abs(bug.y - 1)).toBeLessThan(Math.abs(6 - 2) + Math.abs(4 - 1))
  })

  test('a glitch jumps two or three tiles every third turn, where it said', () => {
    const run = scene({ hero: { x: 1, y: 1 }, monsters: [monster('glitch', 6, 4, { clock: 2, rolls: [0.5, 0.5] })] })
    const plan = at(run, 'glitch')!.intent

    expect(plan).toHaveLength(1)
    expect(plan[0]!.do).toBe('jump')
    const after = turn(run, 'right')
    const to = (plan[0] as { to: Pos }).to
    expect(at(after, 'glitch')).toMatchObject(to)
    expect(Math.abs(to.x - 6) + Math.abs(to.y - 4)).toBeGreaterThanOrEqual(2)
  })

  test('a null walks through walls, and is hit there', () => {
    const run = scene({ level: TWO, hero: { x: 3, y: 2 }, monsters: [monster('null', 4, 2)] })
    expect(canWalk(run, 4, 2)).toBe(false)
    expect(marks(run)).toContainEqual({ kind: 'hit', x: 3, y: 2, damage: 2, later: false })
    expect(at(turn(run, 'right'), 'null')!.hp).toBe(2)

    const coming = scene({ level: TWO, hero: { x: 2, y: 2 }, monsters: [monster('null', 5, 2)] })
    expect(at(turn(coming, 'left'), 'null')).toMatchObject({ x: 4, y: 2 })
  })

  test('a zombie beaten lies down and gets up whole, unless hit on the ground', () => {
    const run = scene({ monsters: [monster('zombie', 5, 3, { hp: 1 })], hero: { x: 4, y: 3 } })
    const down = turn(run, 'right')
    expect(at(down, 'zombie')).toMatchObject({ down: 3, hp: 0 })
    expect(down.hero.xp).toBe(0)

    // Hit on the ground, it is gone for good.
    const gone = turn(down, 'right')
    expect(gone.monsters).toHaveLength(0)
    expect(gone.hero.xp).toBe(MONSTERS.zombie.xp)

    // Left alone, it gets up with all its HP.
    let left = turn(down, 'left')
    left = turn(left, 'left')
    left = turn(left, 'down')
    expect(at(left, 'zombie')).toMatchObject({ down: 0, hp: MONSTERS.zombie.hp })
  })

  test('LEAK leaves a drop every third turn, where it said', () => {
    const run = scene({ hero: { x: 1, y: 1 }, monsters: [monster('leak', 6, 4, { clock: 2 })] })
    const plan = at(run, 'leak')!.intent
    expect(plan[0]!.do).toBe('spawn')

    const after = turn(run, 'right')
    expect(at(after, 'drop')).toMatchObject((plan[0] as { at: Pos }).at)
  })

  test('RACE moves twice a turn', () => {
    const run = scene({ hero: { x: 1, y: 1 }, monsters: [monster('race', 7, 5)] })
    const after = turn(run, 'down')
    const race = at(after, 'race')!

    expect(Math.abs(race.x - 7) + Math.abs(race.y - 5)).toBe(2)
  })

  test('RACE hits at most once a turn', () => {
    const run = scene({ monsters: [monster('race', 5, 3, { hp: 99 })] })
    const after = turn(run, 'right')

    expect(after.hero.hp).toBe(run.hero.hp - MONSTERS.race.attack)
  })

  test('DEADLOCK freezes the hero every fourth turn, unless MUTEX', () => {
    const run = scene({ hero: { x: 1, y: 1 }, monsters: [monster('deadlock', 7, 5, { clock: 3 })] })
    expect(at(run, 'deadlock')!.intent).toEqual([{ do: 'freeze' }])

    const frozen = turn(run, 'right')
    expect(frozen.hero.stuck).toBe(1)
    const still = turn(frozen, 'right')
    expect(still.hero.x).toBe(frozen.hero.x)

    const guarded = scene({ hero: { x: 1, y: 1, accessory: 'mutex' }, monsters: [monster('deadlock', 7, 5, { clock: 3 })] })
    expect(at(guarded, 'deadlock')!.intent[0]?.do).not.toBe('freeze')
  })

  test('DEADLOCK seals its room once the hero is in, and the doors open when it falls', () => {
    const rows = ['#########', '#.......#', '+.......#', '#.......#', '#########']
    const level = room(rows)
    const run = scene({ level, depth: 3, hero: { x: 0, y: 2, weapon: 'kill9' }, monsters: [monster('deadlock', 7, 3, { hp: 1 })] })
    const inside = turn(run, 'right')
    expect(inside.sealed).toBe(true)
    expect(canWalk(inside, 0, 2)).toBe(false)

    // A teleport while sealed stays inside.
    const away = turn({ ...inside, hero: { ...inside.hero, item: 'teleport' } }, 'use')
    expect(inInterior(level.rooms[0]!, away.hero.x, away.hero.y)).toBe(true)

    const lock = at(inside, 'deadlock')!
    const won = turn({ ...inside, hero: { ...inside.hero, x: lock.x - 1, y: lock.y } }, 'right')
    expect(won.status).toBe('won')
    expect(won.sealed).toBe(false)
  })
})

describe('growing', () => {
  test('experience brings levels: more HP, healed, and attack every second level', () => {
    const run = scene({ monsters: [monster('bug', 5, 3, { hp: 1 })], hero: { hp: 3, xp: LEVEL_XP[1]! - 1 } })
    const after = turn(run, 'right')

    expect(after.hero.lv).toBe(2)
    expect(after.hero.maxHp).toBe(13)
    expect(after.hero.hp).toBe(13)
    expect(after.hero.power).toBe(3)
  })

  test('the hero heals 1 HP after 3 steps, then 5, then 8; a hit starts it over', () => {
    let run = scene({ hero: { hp: 1, x: 1, y: 1 } })
    const walk = (count: number) => {
      for (let i = 0; i < count; i++) run = turn(run, i % 2 === 0 ? 'right' : 'left')
    }
    walk(2)
    expect(run.hero.hp).toBe(1)
    walk(1)
    expect(run.hero.hp).toBe(2)
    walk(4)
    expect(run.hero.hp).toBe(2)
    walk(1)
    expect(run.hero.hp).toBe(3)
    expect(run.hero.regen).toEqual([5, 8, 8])

    run = refresh({ ...run, monsters: [monster('bug', run.hero.x + 1, run.hero.y, { hp: 99 })] })
    run = turn(run, 'right')
    expect(run.hero.regen).toEqual([2, 3, 3])
  })
})

describe('slots', () => {
  test('stepping on an item takes it, and leaves the old one on that tile', () => {
    const run = scene({ hero: { weapon: 'fork' }, loot: [{ x: 5, y: 3, what: 'pipe', amount: 0 }] })
    const after = turn(run, 'right')

    expect(after.hero.weapon).toBe('pipe')
    expect(after.loot).toEqual([{ x: 5, y: 3, what: 'fork', amount: 0 }])
    // Not taken back until the hero steps on it again.
    const off = turn(after, 'right')
    expect(off.hero.weapon).toBe('pipe')
    const back = turn(off, 'left')
    expect(back.hero.weapon).toBe('fork')
  })

  test('bits add to the score', () => {
    const run = scene({ loot: [{ x: 5, y: 3, what: 'bits', amount: 7 }] })
    expect(turn(run, 'right').score).toBe(7)
  })

  test('the key opens the treasure door and is spent; without it the door passes no turn', () => {
    const rows = ['#########', '#.......%', '#.......#', '#########']
    const level = room(rows)
    const locked = scene({ level, hero: { x: 7, y: 1 } })
    const tried = turn(locked, 'right')
    expect(tried.turn).toBe(locked.turn)
    expect(tried.messages).toEqual(['LOCKED · FIND THE KEY'])

    const opened = turn(scene({ level, hero: { x: 7, y: 1, key: 'key' } }), 'right')
    expect(opened.treasureOpen).toBe(true)
    expect(opened.hero.key).toBeNull()
    expect(opened.hero.x).toBe(8)
  })
})

describe('items', () => {
  const using = (item: ItemId, parts: Scene = {}) =>
    turn(scene({ ...parts, hero: { ...parts.hero, item } }), 'use')

  test('E with nothing to use passes no turn', () => {
    const run = scene()
    expect(turn(run, 'use').turn).toBe(run.turn)
  })

  test('a patch gives back 4 HP', () => {
    expect(using('patch', { hero: { hp: 3 } }).hero).toMatchObject({ hp: 7, item: null })
  })

  test('fire does 3 damage to every monster in sight', () => {
    const after = using('fire', { monsters: [monster('bug', 6, 4), monster('null', 2, 2)] })
    expect(at(after, 'bug')).toBeUndefined()
    expect(at(after, 'null')?.hp).toBe(1)
  })

  test('ice: the monsters in sight skip their turn', () => {
    const run = scene({ monsters: [monster('bug', 5, 3)], hero: { item: 'ice' } })
    expect(turn(run, 'use').hero.hp).toBe(run.hero.hp)
  })

  test('mapping shows the whole level and its traps', () => {
    const before = scene({ level: TWO, hero: { x: 1, y: 2 }, traps: [{ x: 6, y: 2, kind: 'segfault', shown: false }] })
    expect(before.seen.some(row => row.includes('0'))).toBe(true)

    const after = using('mapping', { level: TWO, hero: { x: 1, y: 2 }, traps: [{ x: 6, y: 2, kind: 'segfault', shown: false }] })
    expect(after.seen.every(row => !row.includes('0'))).toBe(true)
    expect(after.traps[0]!.shown).toBe(true)
  })

  test('teleport puts the hero on a free tile', () => {
    const after = using('teleport')
    expect(after.hero.x === 4 && after.hero.y === 3).toBe(false)
    expect(canWalk(after, after.hero.x, after.hero.y)).toBe(true)
  })

  test('fear sends the monsters in sight away, bosses excepted', () => {
    const run = scene({ monsters: [monster('bug', 5, 3), monster('leak', 4, 4, { hp: 99 })], hero: { item: 'fear' } })
    const after = turn(run, 'use')
    const bug = at(after, 'bug')!
    expect(Math.abs(bug.x - 4) + Math.abs(bug.y - 3)).toBe(2)
    expect(bug.fear).toBe(2)
    expect(at(after, 'leak')!.fear).toBe(0)
  })

  test('time takes the run back one turn, without the scroll', () => {
    const run = scene({ monsters: [monster('bug', 6, 3)], hero: { item: 'time' } })
    const moved = turn(run, 'left')
    const back = turn(moved, 'use')

    expect(back.hero).toEqual({ ...run.hero, item: null })
    expect(back.monsters).toEqual(run.monsters)
    expect(back.undo).toBeNull()
    expect(turn(back, 'use').messages).toEqual(['NOTHING TO USE'])
  })

  test('time picked up in the last turn goes, and what it replaced comes back', () => {
    const run = scene({ hero: { item: 'patch' }, loot: [{ x: 5, y: 3, what: 'time', amount: 0 }] })
    const took = turn(run, 'right')
    expect(took.hero.item).toBe('time')

    const back = turn(took, 'use')
    expect(back.hero.item).toBe('patch')
    expect(back.loot).toEqual([])
  })
})

describe('traps', () => {
  const trapped = (kind: 'segfault' | 'jump' | 'lock', accessory: ItemId | null = null) =>
    turn(scene({ hero: { accessory }, traps: [{ x: 5, y: 3, kind, shown: false }] }), 'right')

  test('SEGFAULT does 3 damage and shows itself', () => {
    const after = trapped('segfault')
    expect(after.hero.hp).toBe(7)
    expect(after.traps[0]!.shown).toBe(true)
  })

  test('JUMP moves the hero; MUTEX holds it', () => {
    expect(trapped('jump').hero).not.toMatchObject({ x: 5, y: 3 })
    expect(trapped('jump', 'mutex').hero).toMatchObject({ x: 5, y: 3 })
  })

  test('LOCK holds the hero 2 turns; MUTEX holds it off', () => {
    const locked = trapped('lock')
    const one = turn(locked, 'right')
    const two = turn(one, 'right')
    const free = turn(two, 'right')
    expect([one.hero.x, two.hero.x, free.hero.x]).toEqual([5, 5, 6])
    expect(trapped('lock', 'mutex').hero.stuck).toBe(0)
  })

  test('MAP shows the traps in sight', () => {
    const run = scene({ hero: { accessory: 'map' }, traps: [{ x: 1, y: 5, kind: 'lock', shown: false }] })
    expect(run.traps[0]!.shown).toBe(true)
  })
})

describe('the map key', () => {
  test('opens and closes the map; a key while it is open only closes it', () => {
    const run = scene()
    const open = toggleMap(run)
    expect(open.mapOpen).toBe(true)
    const closed = turn(open, 'right')
    expect(closed.mapOpen).toBe(false)
    expect(closed.hero.x).toBe(run.hero.x)
  })
})

describe('making a depth', () => {
  const SEEDS = Array.from({ length: 60 }, (_, i) => i * 7919 + 3)

  /** Floor reachable from `from`, the treasure door shut. */
  function reach(level: Level, from: Pos) {
    const open = (x: number, y: number) => '.=+>'.includes(tileAt(level, x, y))
    const seen = new Set([from.y * level.width + from.x])
    const queue = [from]
    while (queue.length > 0) {
      const at = queue.shift()!
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const x = at.x + dx
        const y = at.y + dy
        if (!open(x, y) || seen.has(y * level.width + x)) continue
        seen.add(y * level.width + x)
        queue.push({ x, y })
      }
    }
    return seen
  }

  test('the same seed makes the same depth', () => {
    expect(makeDepth(1, new Rng(42))).toEqual(makeDepth(1, new Rng(42)))
    expect(makeDepth(1, new Rng(42))).not.toEqual(makeDepth(1, new Rng(43)))
  })

  test('every room but the treasure room can be reached without the key', () => {
    for (const seed of SEEDS) {
      for (const depth of [1, 2, 3]) {
        const { level, hero } = makeDepth(depth, new Rng(seed))
        const reached = reach(level, hero)
        level.rooms.forEach((one, index) => {
          if (index === level.treasureRoom) return
          const inside = interior(one)[0]!
          expect(reached.has(inside.y * level.width + inside.x)).toBe(true)
        })
      }
    }
  })

  test('the treasure room has one door, locked; its key and the boss are outside it', () => {
    for (const seed of SEEDS) {
      const made = makeDepth(1, new Rng(seed))
      const { level } = made
      const treasure = level.rooms[level.treasureRoom]!
      const doors = doorsOf(level, treasure)
      expect(doors).toHaveLength(1)
      expect(tileAt(level, doors[0]!.x, doors[0]!.y)).toBe('%')

      const key = made.loot.find(one => one.what === 'key')!
      expect(roomAt(level, key.x, key.y)).not.toBe(level.treasureRoom)
      expect(roomAt(level, key.x, key.y)).not.toBe(level.entrance)
      const boss = made.monsters[0]!
      expect(boss.kind).toBe('leak')
      expect(roomAt(level, boss.x, boss.y)).toBe(level.bossRoom)
      expect(level.bossRoom).not.toBe(level.treasureRoom)
      expect(level.bossRoom).not.toBe(level.entrance)
    }
  })

  test('no room lies beyond the boss room: each is reached without going through it', () => {
    for (const seed of SEEDS) {
      for (const depth of [1, 2, 3]) {
        const { level, hero } = makeDepth(depth, new Rng(seed))
        const boss = level.rooms[level.bossRoom]!
        const open = (x: number, y: number) => '.=+>%'.includes(tileAt(level, x, y)) && !inRoom(boss, x, y)
        const seen = new Set([hero.y * level.width + hero.x])
        const queue: Pos[] = [hero]
        while (queue.length > 0) {
          const at = queue.shift()!
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
            const x = at.x + dx
            const y = at.y + dy
            if (!open(x, y) || seen.has(y * level.width + x)) continue
            seen.add(y * level.width + x)
            queue.push({ x, y })
          }
        }
        const treasureDoor = doorsOf(level, level.rooms[level.treasureRoom]!)[0]!
        expect(seen.has(treasureDoor.y * level.width + treasureDoor.x)).toBe(true)
        level.rooms.forEach((one, index) => {
          if (index === level.bossRoom || index === level.treasureRoom) return
          const inside = interior(one)[0]!
          expect(seen.has(inside.y * level.width + inside.x)).toBe(true)
        })
      }
    }
  })

  test('the boss stands on the stairs, but at the last depth there are none', () => {
    for (const seed of SEEDS.slice(0, 10)) {
      const one = makeDepth(1, new Rng(seed))
      expect(one.level.stairs).toMatchObject({ x: one.monsters[0]!.x, y: one.monsters[0]!.y })
      expect(makeDepth(3, new Rng(seed)).level.stairs).toBeNull()
    }
  })

  test('nothing shares a tile, and nothing starts in the entrance but the hero and items', () => {
    for (const seed of SEEDS) {
      const made = makeDepth(2, new Rng(seed))
      const tiles = [made.hero, ...made.monsters, ...made.loot, ...made.traps].map(one => `${one.x},${one.y}`)
      expect(new Set(tiles).size).toBe(tiles.length)
      for (const one of [...made.monsters, ...made.traps]) {
        expect(roomAt(made.level, one.x, one.y)).not.toBe(made.level.entrance)
      }
    }
  })
})

describe('a whole depth', () => {
  test('going down the stairs after the boss starts the next depth', () => {
    const rows = ['#######', '#..>..#', '#######']
    const level = { ...room(rows), stairs: { x: 3, y: 1 } }
    const run = scene({ level, hero: { x: 2, y: 1, key: 'key' }, bossDown: true })
    const down = turn(run, 'right')

    expect(down.depth).toBe(2)
    expect(down.hero.key).toBeNull()
    expect(down.score).toBe(run.score + 50)
    expect(down.undo).toBeNull()
    expect(sight(down).size).toBeGreaterThan(0)
  })

  test('the stairs do nothing while the boss lives', () => {
    const rows = ['#######', '#..>..#', '#######']
    const level = { ...room(rows), stairs: { x: 3, y: 1 } }
    const after = turn(scene({ level, hero: { x: 2, y: 1 } }), 'right')

    expect(after.depth).toBe(1)
    expect(after.messages).toContain('LEAK HOLDS THE STAIRS')
  })

  // Whole depths played at random: about 1 s here, more on a CI runner.
  test('random play never breaks a run', { timeoutMs: 20_000 }, () => {
    const keys: Action[] = ['up', 'down', 'left', 'right', 'use']
    for (let seed = 1; seed <= 6; seed++) {
      let run = newRun(seed)
      const rng = new Rng(seed)
      for (let step = 0; step < 300 && run.status === 'playing'; step++) {
        run = turn(run, rng.pick(keys))
        expect(run.hero.hp).toBeGreaterThanOrEqual(0)
        expect(run.hero.hp).toBeLessThanOrEqual(run.hero.maxHp)
        const tiles = run.monsters.map(one => `${one.x},${one.y}`)
        expect(new Set(tiles).size).toBe(tiles.length)
        expect(tiles).not.toContain(`${run.hero.x},${run.hero.y}`)
        if (step % 50 === 0) expect(JSON.parse(JSON.stringify(run))).toEqual(run)
      }
    }
  })
})

describe('a monster in the terminal', () => {
  /** The tile's two rows of characters, the first three cells of each: the monster's. */
  const drawn = (run: Run, x: number, y: number) =>
    tileBlock(run, sceneOf(run), x, y).map(row => row.slice(0, 3).map(cell => cell.char).join(''))

  test('a monster is its figure over a bar of its HP, a notch a third of it', () => {
    expect(drawn(scene({ monsters: [monster('bug', 5, 3)] }), 5, 3)).toEqual(['╲ж╱', '▰▰▰'])
    expect(drawn(scene({ monsters: [monster('bug', 5, 3, { hp: 1 })] }), 5, 3)).toEqual(['╲ж╱', '▰▱▱'])
    // DEADLOCK: 10 HP of 28 is two notches, rounded up.
    expect(drawn(scene({ monsters: [monster('deadlock', 5, 3, { hp: 10 })] }), 5, 3)).toEqual(['⊏⊠⊐', '▰▰▱'])
  })

  test('a zombie on the ground sleeps, its bar empty', () => {
    const run = scene({ monsters: [monster('zombie', 5, 3, { down: 2, hp: 0 })] })
    expect(drawn(run, 5, 3)).toEqual(['ƶᶻᶻ', '▱▱▱'])
  })

  test('the bar counts the HP a monster has at its depth', () => {
    // A bug at depth 3 has 3 + 4 HP: 3 of 7 is two notches, rounded up.
    const run = scene({ depth: 3, monsters: [monster('bug', 5, 3, { hp: 3 })] })
    expect(drawn(run, 5, 3)).toEqual(['╲ж╱', '▰▰▱'])
  })
})

describe('things on the ground in the terminal', () => {
  const drawn = (run: Run, x: number, y: number) =>
    tileBlock(run, sceneOf(run), x, y).map(row => row.slice(0, 3).map(cell => cell.char).join(''))

  test('an item is its symbol over its name: scrolls of one symbol tell apart', () => {
    const run = scene({
      loot: [
        { x: 5, y: 3, what: 'fork', amount: 0 },
        { x: 3, y: 3, what: 'fire', amount: 0 },
        { x: 4, y: 2, what: 'ice', amount: 0 },
      ],
    })
    expect(drawn(run, 5, 3)).toEqual([' ψ ', 'FRK'])
    expect(drawn(run, 3, 3)).toEqual([' ▤ ', 'FIR'])
    expect(drawn(run, 4, 2)).toEqual([' ▤ ', 'ICE'])
  })

  test('a trap found, and the stairs, are drawn the same way', () => {
    const level = room(['#########', '#.......#', '#.......#', '#....>..#', '#.......#', '#.......#', '#########'])
    const run = scene({ level, traps: [{ x: 3, y: 3, kind: 'segfault', shown: true }] })
    expect(drawn(run, 3, 3)).toEqual([' × ', 'SEG'])
    expect(drawn(run, 5, 3)).toEqual([' ▟ ', 'DWN'])
  })
})

describe('you in the terminal', () => {
  const drawn = (run: Run) =>
    tileBlock(run, sceneOf(run), run.hero.x, run.hero.y).map(row => row.slice(0, 3).map(cell => cell.char).join(''))

  test('you are your face over your cape, whatever you carry', () => {
    expect(drawn(scene())).toEqual([' ☻ ', '◢▀◣'])
    expect(drawn(scene({ hero: { armor: 'firewall', weapon: 'fork', hp: 4 } }))).toEqual([' ☻ ', '◢▀◣'])
  })

  test('a hit on you fills your tile red, its damage in the top right cell, clear of you', () => {
    const run = scene({ monsters: [monster('bug', 5, 3)] })
    const tile = tileBlock(run, sceneOf(run), run.hero.x, run.hero.y)
    expect(tile.map(row => row.slice(0, 3).map(cell => cell.char).join(''))).toEqual([' ☻ ', '◢▀◣'])
    expect(tile[0]![3]!.char).toMatch(/^[1-9+]$/)
    expect(tile[0]![3]!.background).toBe(tile[1]![1]!.background)
  })
})
