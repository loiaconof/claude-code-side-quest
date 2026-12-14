// The mod's state contract: every value it keeps in `$.state`.

/** The id of the game open in the pane, or '' while the menu shows. */
export type Screen = string

/** The best Snake score of this session: food eaten in one game. */
export type SnakeBest = number

/** One key the pane heard for the Snake board, numbered so the board takes it once. */
export type PaneKey = { seq: number; key: string }

/** The newest keys the pane heard for the Snake board, oldest first. */
export type SnakeKeys = PaneKey[]

// Stack Dive: a run, as hooks/games/stack-dive/rules.ts plays it. Plain JSON.

export type DivePos = { readonly x: number; readonly y: number }

export type MonsterKind = 'bug' | 'glitch' | 'null' | 'zombie' | 'drop' | 'leak' | 'race' | 'deadlock'

export type ItemId =
  | 'fork'
  | 'pipe'
  | 'kill9'
  | 'firewall'
  | 'sandbox'
  | 'container'
  | 'profiler'
  | 'mutex'
  | 'map'
  | 'key'
  | 'patch'
  | 'time'
  | 'fire'
  | 'ice'
  | 'mapping'
  | 'teleport'
  | 'shield'
  | 'fear'

export type TrapKind = 'segfault' | 'jump' | 'lock'

/** A room's outer rectangle, walls included. */
export type DiveRoom = { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

export type DiveLevel = {
  readonly width: number
  readonly height: number
  /**
   * One string a row, a character a tile: ` ` rock, `#` wall, `.` floor,
   * `=` corridor, `+` door, `%` the treasure room's locked door, `>` stairs.
   */
  readonly tiles: readonly string[]
  readonly rooms: readonly DiveRoom[]
  /** Indexes into `rooms`. */
  readonly entrance: number
  readonly bossRoom: number
  readonly treasureRoom: number
  /** Where the stairs are; none at the last depth. */
  readonly stairs: DivePos | null
}

export type Loot = {
  readonly x: number
  readonly y: number
  /** An item, or a pile of bits. */
  readonly what: ItemId | 'bits'
  /** How many bits the pile holds; 0 for an item. */
  readonly amount: number
}

export type Trap = { readonly x: number; readonly y: number; readonly kind: TrapKind; readonly shown: boolean }

/** One thing a monster does in a turn. */
export type Step =
  | { do: 'move'; to: DivePos }
  | { do: 'hit'; at: DivePos }
  | { do: 'jump'; to: DivePos }
  | { do: 'spawn'; at: DivePos }
  | { do: 'freeze' }
  | { do: 'rise' }

export type Monster = {
  id: number
  kind: MonsterKind
  x: number
  y: number
  hp: number
  /** Asleep until the hero first sees it; then it acts every turn. */
  awake: boolean
  /** A beaten zombie: turns left on the ground. */
  down: number
  /** Turns it has acted, for what it does every few turns. */
  clock: number
  /** Turns left fleeing (scroll of fear). */
  fear: number
  /** Turns left frozen (scroll of ice). */
  frozen: number
  /** Its next two random numbers, rolled ahead so its choices can be shown. */
  rolls: [number, number]
  /** What it does next turn. */
  intent: Step[]
  /** What it means to do the turn after, as far as it can be known (PROFILER). */
  later: Step[]
}

export type Hero = {
  x: number
  y: number
  hp: number
  maxHp: number
  lv: number
  xp: number
  /** Attack without a weapon. */
  power: number
  weapon: ItemId | null
  armor: ItemId | null
  accessory: ItemId | null
  key: ItemId | null
  item: ItemId | null
  /** Healing on the move: [previous gap, this gap, steps left], Fibonacci. */
  regen: [number, number, number]
  /** Hits the shield still stops. */
  shield: number
  /** Turns left that the hero cannot move (LOCK, DEADLOCK's freeze). */
  stuck: number
}

export type RunStatus = 'playing' | 'dead' | 'won'

export type Run = {
  /** The random state. */
  seed: number
  /** 1 to 3. */
  depth: number
  /** Turns played. */
  turn: number
  level: DiveLevel
  /** What the hero has seen, a row a string, `1` for seen. */
  seen: string[]
  hero: Hero
  monsters: Monster[]
  loot: Loot[]
  traps: Trap[]
  treasureOpen: boolean
  /** DEADLOCK closed its room's doors. */
  sealed: boolean
  /** This depth's boss is beaten: the stairs take the hero down. */
  bossDown: boolean
  score: number
  status: RunStatus
  /** What happened this turn, first said first. */
  messages: string[]
  /** What beat the hero. */
  killer: string | null
  /** The map is open over the screen. */
  mapOpen: boolean
  nextId: number
  /** The run before the last turn, for the scroll of time. */
  undo: Snapshot | null
}

/** A run without what a step back leaves as it is. */
export type Snapshot = Omit<Run, 'level' | 'seen' | 'undo' | 'mapOpen'>

/** The Stack Dive run of this session, or null before the first. */
export type DiveRun = Run | null

/** The best Stack Dive score of this session. */
export type DiveBest = number

declare module 'claude-code' {
  interface PluginState {
    'side-quest': {
      screen: Shaped<Screen>
      snakeBest: Shaped<SnakeBest>
      snakeKeys: Shaped<SnakeKeys>
      diveRun: Shaped<DiveRun>
      diveBest: Shaped<DiveBest>
    }
  }
}
