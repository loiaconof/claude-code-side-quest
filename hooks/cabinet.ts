// The cabinet that frames every screen of the pane: a vector arcade cabinet,
// lines only, whose side walls are the screen's own edges, so it costs no
// column beyond the screen's two.
//
// Everything here is pure. `cabinetFor` measures the cabinet for a pane, and
// the other functions compose its rows as runs of colored text, each row
// exactly as wide as the cabinet. The pane draws the rows above and below the
// screen and the menu's screen; a game's Client board draws its own screen
// with `screenTop`-like borders (see games/snake/board.tsx).
//
// How tall the cabinet is depends on the pane's rows alone, so the menu and
// a game share one: the richest tier that still leaves the screen its 16 rows.

import { ARCADE, center, marquee, spaced } from './arcade'

/** S: borders only. M: marquee and deck. L: two-line marquee, deck, coin door. XL: tube logo. */
export type Tier = 'S' | 'M' | 'L' | 'XL'

/** One run of text in a row of the cabinet, in one color. */
export type Seg = {
  readonly text: string
  readonly color: string
  readonly bold?: boolean
  /** The color behind the text, where it is not the screen's: a half-block pixel's lower half. */
  readonly background?: string
  /** The key of the Button these columns are, when they are one. */
  readonly button?: string
  /** Columns a plain Button draws itself, its hotkey and a colon ("1: "): the pane draws no Text there. */
  readonly hotkey?: string
}

/** One row of the cabinet, exactly as wide as the cabinet. */
export type Row = readonly Seg[]

/** The cabinet measured for a pane. */
export type Cabinet = {
  readonly tier: Tier
  /** The screen's width in game cells, and in columns inside the walls. */
  readonly cells: number
  readonly inner: number
  /** The whole cabinet's width in columns: the inner width and two walls. */
  readonly width: number
  /** The rows between the screen's top and bottom borders. */
  readonly screenRows: number
}

/** A game cell is two columns wide, so it looks square in a terminal. */
export const CELL_COLUMNS = 2
const MIN_CELLS = 8
const MAX_CELLS = 24
const MIN_SCREEN_ROWS = 5
export const MAX_SCREEN_ROWS = 16

/** Rows each tier spends around the screen: borders, marquee, deck, coin door. */
export const CHROME_ROWS: Readonly<Record<Tier, number>> = { S: 3, M: 6, L: 12, XL: 18 }

// The tube-letter logo of tier XL, one letter five columns wide and three rows tall.
const LETTERS: Readonly<Record<string, readonly [string, string, string]>> = {
  S: ['┌────', '└───┐', '────┘'],
  I: ['──┬──', '  │  ', '──┴──'],
  D: ['┬───┐', '│   │', '┴───┘'],
  E: ['┌────', '├─── ', '└────'],
  Q: ['┌───┐', '│   │', '└──┼┘'],
  U: ['┬   ┬', '│   │', '└───┘'],
  T: ['──┬──', '  │  ', '  │  '],
}

const tubes = (word: string) =>
  [0, 1, 2].map(row =>
    word
      .split('')
      .map(letter => LETTERS[letter]![row as 0 | 1 | 2])
      .join(' '),
  )

const LOGO_TOP = tubes('SIDE')
const LOGO_BOTTOM = tubes('QUEST')
/** The logo's widest line: QUEST, 29 columns. */
const LOGO_COLUMNS = LOGO_BOTTOM[0]!.length

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** The cabinet for a pane body of `columns` by `rows`. */
export function cabinetFor(columns: number, rows: number): Cabinet {
  const cells = clamp(Math.floor((columns - 2) / CELL_COLUMNS), MIN_CELLS, MAX_CELLS)
  const inner = cells * CELL_COLUMNS
  const tier = tierFor(rows, inner)

  return {
    tier,
    cells,
    inner,
    width: inner + 2,
    screenRows: clamp(rows - CHROME_ROWS[tier], MIN_SCREEN_ROWS, MAX_SCREEN_ROWS),
  }
}

/** The richest tier that leaves the screen its 16 rows; XL also needs room for its logo. */
export function tierFor(rows: number, inner: number): Tier {
  if (rows >= CHROME_ROWS.XL + MAX_SCREEN_ROWS && inner >= LOGO_COLUMNS) return 'XL'
  if (rows >= CHROME_ROWS.L + MAX_SCREEN_ROWS) return 'L'
  if (rows >= CHROME_ROWS.M + MAX_SCREEN_ROWS) return 'M'

  return 'S'
}

// Runs and rows.

export const seg = (text: string, color: string, bold = false): Seg =>
  bold ? { text, color, bold } : { text, color }

const line = (text: string): Seg => seg(text, ARCADE.line)

/** A row's width in columns. */
export const rowWidth = (row: Row) => row.reduce((sum, one) => sum + one.text.length, 0)

/** `parts` joined by a dim " · ", as the cabinet's hints read. */
export function hint(...parts: string[]): Row {
  return parts.flatMap((part, index) =>
    index === 0 ? [seg(part, ARCADE.dim)] : [seg(' · ', ARCADE.dim), seg(part, ARCADE.dim)],
  )
}

/** `row` cut to `columns`. */
export function cut(row: Row, columns: number): Row {
  const kept: Seg[] = []
  let left = columns
  for (const one of row) {
    if (left <= 0) break
    kept.push(one.text.length <= left ? one : { ...one, text: one.text.slice(0, left) })
    left -= one.text.length
  }

  return kept
}

/** A line across the cabinet with no words: ┌──┐, ╞══╡, ├──┤, └──┘. */
export function edge(width: number, left: string, fill: string, right: string): Row {
  return [line(left + fill.repeat(Math.max(0, width - 2)) + right)]
}

/** A row inside the walls: `content` set left (or centered), the rest blank. */
export function walled(width: number, content: Row = [], align: 'left' | 'center' = 'left'): Row {
  const inner = width - 2
  const kept = cut(content, inner)
  const room = inner - rowWidth(kept)
  const before = align === 'center' ? Math.floor(room / 2) : 0
  const pad = (columns: number) => (columns > 0 ? [seg(' '.repeat(columns), ARCADE.line)] : [])

  return [line('│'), ...pad(before), ...kept, ...pad(room - before), line('│')]
}

/** A group of runs set into a border line, with a space on each side when `pad`. */
export type Item = { readonly segs: Row; readonly pad?: boolean }

const padded = (segs: Row): Item => ({ segs, pad: true })
const bare = (segs: Row): Item => ({ segs, pad: false })

/** Fill before the first item and after the last; the rest is shared between the items. */
type Ends = { readonly lead: number; readonly tail: number } | 'center'

/**
 * A border line with `items` set into it, or undefined where they do not fit.
 * Between items the fill is shared, the later gaps taking what does not divide.
 */
export function spread(
  width: number,
  corners: readonly [string, string],
  fill: string,
  items: readonly Item[],
  ends: Ends,
): Row | undefined {
  const inner = width - corners[0].length - corners[1].length
  const sizes = items.map(one => rowWidth(one.segs) + (one.pad ? 2 : 0))
  const free = inner - sizes.reduce((sum, size) => sum + size, 0)
  if (items.length === 0) return edge(width, corners[0], fill, corners[1])
  if (free < 0) return undefined

  let gaps: number[]
  if (ends === 'center' || items.length === 1) {
    const lead = ends === 'center' ? Math.floor(free / 2) : Math.min(ends.lead, free)
    gaps = [lead, free - lead]
  } else {
    const between = items.length - 1
    const middle = free - ends.lead - ends.tail
    if (middle < between) return undefined
    const base = Math.floor(middle / between)
    const extra = middle - base * between
    gaps = [
      ends.lead,
      ...Array.from({ length: between }, (_, index) => base + (index >= between - extra ? 1 : 0)),
      ends.tail,
    ]
  }

  const row: Seg[] = [line(corners[0] + fill.repeat(gaps[0]!))]
  items.forEach((one, index) => {
    if (one.pad) row.push(line(' '))
    row.push(...one.segs)
    if (one.pad) row.push(line(' '))
    row.push(line(fill.repeat(gaps[index + 1]!) + (index === items.length - 1 ? corners[1] : '')))
  })

  return row
}

/** The first row that fits, else `fallback`. */
function firstFit(fallback: Row, ...rows: (Row | undefined)[]): Row {
  return rows.find(one => one !== undefined) ?? fallback
}

// The screen's borders.

/** The corners of the screen's top border: on the cabinet's top in S, under the marquee above it. */
export const screenCorners = (cabinet: Cabinet): readonly [string, string] =>
  cabinet.tier === 'S' ? ['╒', '╕'] : ['╞', '╡']

/** A name as the cabinet spells it on the screen's border: white spaced capitals. */
const title = (name: string, width: number): Row => [seg(marquee(name, width), ARCADE.ink, true)]

const versionSeg = (version: string) => seg(`V${version}`, ARCADE.dim)

/**
 * The screen's top border over the menu or a placeholder: the screen's name,
 * centered. In tier S it is also the cabinet's top: the name, and the version
 * where one is given.
 */
export function screenTop(cabinet: Cabinet, name: string, version?: string): Row {
  const { width, inner } = cabinet
  const corners = screenCorners(cabinet)
  const plain = edge(width, corners[0], '═', corners[1])
  if (cabinet.tier !== 'S') {
    return firstFit(
      plain,
      spread(width, corners, '═', [padded(title(name, inner - 4))], 'center'),
      spread(width, corners, '═', [padded([seg(name.toUpperCase(), ARCADE.ink, true)])], 'center'),
    )
  }

  const ends = { lead: 1, tail: 1 }
  const named = (text: string) => padded([seg(text, ARCADE.ink, true)])
  const withVersion = (text: string) =>
    version === undefined
      ? undefined
      : spread(width, corners, '═', [named(text), padded([versionSeg(version)])], ends)

  return firstFit(
    plain,
    withVersion(spaced(name)),
    withVersion(name.toUpperCase()),
    spread(width, corners, '═', [named(spaced(name))], 'center'),
    spread(width, corners, '═', [named(name.toUpperCase())], 'center'),
  )
}

/**
 * A game's top border: its name and the scores, "1UP 00080" and "HI 00120".
 * Narrower, the name goes first, then the labels; the digits stay.
 */
export function scoresTop(cabinet: Cabinet, name: string, score: string, best: string): Row {
  const { width } = cabinet
  const corners = screenCorners(cabinet)
  const mine = (label: boolean) =>
    padded(label ? [seg('1UP', ARCADE.accent, true), seg(` ${score}`, ARCADE.text)] : [seg(score, ARCADE.text)])
  const high = (label: boolean) =>
    padded(label ? [seg('HI', ARCADE.title, true), seg(` ${best}`, ARCADE.text)] : [seg(best, ARCADE.text)])
  const named = padded([seg(name.toUpperCase(), ARCADE.ink, true)])

  return firstFit(
    edge(width, corners[0], '═', corners[1]),
    spread(width, corners, '═', [named, mine(true), high(true)], { lead: 1, tail: 2 }),
    spread(width, corners, '═', [mine(true), high(true)], { lead: 1, tail: 1 }),
    spread(width, corners, '═', [mine(false), high(false)], { lead: 1, tail: 1 }),
    spread(width, corners, '═', [mine(false), high(false)], { lead: 0, tail: 0 }),
  )
}

/** The screen's bottom border: the first of `texts` that fits, centered, or a plain line. */
export function screenBottom(cabinet: Cabinet, ...texts: Row[]): Row {
  const { width } = cabinet

  return firstFit(
    edge(width, '╞', '═', '╡'),
    ...texts.map(text => spread(width, ['╞', '╡'], '═', [padded(text)], 'center')),
  )
}

// Above the screen: the marquee.

/** The rows above the screen's top border: none in S, the marquee in M and L, the logo in XL. */
export function marqueeRows(cabinet: Cabinet): Row[] {
  const { width, inner, tier } = cabinet
  const top = edge(width, '┌', '─', '┐')
  const name = walled(width, [seg(marquee('Side Quest', inner), ARCADE.ink, true)], 'center')
  const arcade = walled(width, [seg(marquee('Arcade', inner), ARCADE.line)], 'center')
  const logo = (lines: string[], color: string) =>
    lines.map(text => walled(width, [seg(center(text, inner).trimEnd(), color, true)], 'left'))

  switch (tier) {
    case 'S':
      return []
    case 'M':
      return [top, name]
    case 'L':
      return [top, name, arcade]
    case 'XL':
      return [top, ...logo(LOGO_TOP, ARCADE.ink), walled(width), ...logo(LOGO_BOTTOM, ARCADE.line)]
  }
}

// Below the screen: the deck, the coin door and the base.

/**
 * A key on the deck. `stick` is the joystick (the arrows), `live` a key that
 * acts here, `off` one that does nothing yet, `esc` the key back to the chat.
 */
export type DeckKey = {
  readonly key: string
  readonly label: string
  readonly kind: 'stick' | 'live' | 'off' | 'esc'
  /** The Button the key is, if it is one. */
  readonly button?: string
  /** A Button for each character of `key` instead (a joystick of arrows), if any. */
  readonly buttons?: readonly string[]
  /**
   * The Button's hotkey, if it has one: a plain Button draws it itself, with a
   * colon ("z: "), in place of `key`, which is as wide.
   */
  readonly hotkey?: string
}

const keyColor = (one: DeckKey) =>
  one.kind === 'live' ? ARCADE.ink : one.kind === 'off' ? ARCADE.dim : ARCADE.line

const labelColor = (one: DeckKey, tier: Tier) =>
  one.kind === 'live' || (one.kind === 'stick' && tier === 'M') ? ARCADE.line : ARCADE.dim

const keySeg = (one: DeckKey): Seg[] => {
  const drawn = seg(one.key, keyColor(one), one.kind === 'live')
  const { buttons } = one
  if (buttons && buttons.length === one.key.length) {
    return [...one.key].map((char, index) => ({ ...drawn, text: char, button: buttons[index]! }))
  }

  if (one.button && one.hotkey) return hotkeySeg(one)

  return [one.button ? { ...drawn, button: one.button } : drawn]
}

/**
 * A key with a hotkey: its plain Button draws the hotkey and a colon itself
 * ("z: "), then the label, or a space where the deck draws the label apart.
 */
const hotkeySeg = (one: DeckKey, label?: Seg): Seg[] => [
  { text: `${one.hotkey}: `, color: ARCADE.line, hotkey: one.hotkey, button: one.button },
  { ...(label ?? seg(' ', ARCADE.line)), button: one.button },
]

/** How many columns a key takes on the deck. */
const keyWidth = (one: DeckKey) => rowWidth(keySeg(one))

/** Fill from the left and the right of `row` to center it in `columns`, keys right of center as the deck has them. */
function inColumn(row: Row, columns: number): Row {
  const room = columns - rowWidth(row)
  const before = Math.ceil(room / 2)
  const blank = (count: number) => (count > 0 ? [seg(' '.repeat(count), ARCADE.line)] : [])

  return [...blank(before), ...row, ...blank(room - before)]
}

/**
 * Spaces around and between the deck's columns, `sizes` wide, in `inner`
 * columns, or undefined where they do not fit a space apart. At 38 columns
 * the deck reads 2 · stick · 5 · keys 2 apart · 3 · Esc · 3; wider or
 * narrower, each gap scales with the room, the keys stay evenly apart and the
 * two ends share the rest.
 */
function deckGaps(inner: number, keys: readonly DeckKey[], sizes: readonly number[]): number[] | undefined {
  const free = inner - sizes.reduce((sum, size) => sum + size, 0)
  const scale = free / 17
  const wanted = keys.slice(1).map((one, index) =>
    keys[index]!.kind === 'stick' ? Math.round(5 * scale) : one.kind === 'esc' ? Math.round(3 * scale) : Math.floor(2 * scale),
  )
  const between = wanted.map(one => Math.max(1, one))
  // Too little room: the widest gaps give way first, down to one space.
  while (between.reduce((sum, one) => sum + one, 0) > free) {
    const widest = between.indexOf(Math.max(...between))
    if (between[widest]! <= 1) return undefined
    between[widest]!--
  }
  const rest = free - between.reduce((sum, one) => sum + one, 0)
  const lead = Math.floor(rest / 2)

  return [lead, ...between, rest - lead]
}

/** Blocks laid along the deck with `gaps` around them, inside the walls. */
function laid(width: number, blocks: readonly Row[], gaps: readonly number[]): Row {
  const blank = (count: number) => (count > 0 ? [seg(' '.repeat(count), ARCADE.line)] : [])
  const content: Seg[] = [...blank(gaps[0]!)]
  blocks.forEach((block, index) => content.push(...block, ...blank(gaps[index + 1]!)))

  return walled(width, content)
}

/** The deck in one row (tier M): each key and its label, keys that share a label grouped. */
function deckLine(cabinet: Cabinet, keys: readonly DeckKey[]): Row {
  const { width, inner, tier } = cabinet
  const shown = keys.filter(one => one.kind !== 'esc')
  const groups: DeckKey[][] = []
  for (const one of shown) {
    const last = groups[groups.length - 1]
    if (last && last[0]!.label === one.label && one.kind === 'off') last.push(one)
    else groups.push([one])
  }

  const withLabels = groups.map(group => {
    const first = group[0]!
    const button = group.every(one => one.button === first.button) ? first.button : undefined
    const row: Seg[] = []
    const label = seg(first.label, labelColor(first, tier))
    if (first.hotkey && first.button) return hotkeySeg(first, label)
    group.forEach((one, index) => row.push(...(index > 0 ? [seg(' ', ARCADE.line)] : []), ...keySeg(one)))
    row.push(seg(' ', ARCADE.line), label)

    return button ? row.map(one => ({ ...one, button })) : row
  })
  const keysOnly = shown.map(one => keySeg(one))

  for (const blocks of [withLabels, keysOnly]) {
    const sizes = blocks.map(rowWidth)
    const free = inner - sizes.reduce((sum, size) => sum + size, 0)
    if (free < blocks.length - 1) continue
    // Spaced evenly. What does not divide goes to the gaps between, as far as
    // they share it alike, and the rest to the end.
    const base = Math.floor(free / (blocks.length + 1))
    const gaps = Array.from({ length: blocks.length + 1 }, () => base)
    const left = free - base * (blocks.length + 1)
    const between = blocks.length - 1
    const each = between > 0 ? Math.floor(left / between) : 0
    for (let index = 1; index <= between; index++) gaps[index]! += each
    gaps[gaps.length - 1]! += left - each * between

    return laid(width, blocks, gaps)
  }

  return walled(width, keysOnly.flat())
}

/** The deck in columns (tiers L and XL): a row of keys over a row of labels, the joystick on top in XL. */
function deckColumns(cabinet: Cabinet, keys: readonly DeckKey[]): Row[] {
  const { width, inner, tier } = cabinet
  const attempts: { keys: readonly DeckKey[]; labels: boolean }[] = [
    { keys, labels: true },
    { keys, labels: false },
    { keys: keys.filter(one => one.kind !== 'esc' && one.kind !== 'stick'), labels: false },
  ]

  for (const attempt of attempts) {
    const sizes = attempt.keys.map(one =>
      attempt.labels ? Math.max(keyWidth(one), one.label.length) : keyWidth(one),
    )
    const gaps = deckGaps(inner, attempt.keys, sizes)
    if (!gaps) continue

    const keyBlocks = attempt.keys.map((one, index) => inColumn(keySeg(one), sizes[index]!))
    const labelBlocks = attempt.keys.map((one, index) =>
      attempt.labels
        ? inColumn([seg(one.label, labelColor(one, tier))], sizes[index]!)
        : inColumn([], sizes[index]!),
    )
    const keysRow = laid(width, keyBlocks, gaps)
    const labelsRow = laid(width, labelBlocks, gaps)
    if (tier !== 'XL') return [keysRow, labelsRow]

    // XL: the joystick's ball above its key's row, its stick in the ball's place.
    const stickAt = attempt.keys.findIndex(one => one.kind === 'stick')
    if (stickAt < 0) return [walled(width), keysRow, labelsRow]
    const ballBlocks = keyBlocks.map((block, index) => (index === stickAt ? block : inColumn([], sizes[index]!)))
    const stick = attempt.keys[stickAt]!
    const stickBlocks = keyBlocks.map((block, index) =>
      index === stickAt ? inColumn([seg(center('│', stick.key.length), keyColor(stick))], sizes[index]!) : block,
    )

    return [laid(width, ballBlocks, gaps), laid(width, stickBlocks, gaps), labelsRow]
  }

  const blank = walled(width)

  return tier === 'XL' ? [blank, blank, blank] : [blank, blank]
}

/** The coin door (tiers L and XL): two lit coin slots, the version between them. */
function coinDoor(cabinet: Cabinet, version: string): Row[] {
  const { width, inner } = cabinet
  const between = Math.max(1, Math.min(11, inner - 6))
  const label = `V${version}`
  const showsVersion = between >= label.length + 2
  const door = (left: Row, middle: Row, right: Row) =>
    walled(width, [...left, ...inColumnFloor(middle, between), ...right], 'center')
  const slot = (row: 0 | 1 | 2): Row =>
    row === 1 ? [line('│'), seg('|', ARCADE.ink, true), line('│')] : [line(row === 0 ? '┌─┐' : '└─┘')]

  return [
    edge(width, '├', '─', '┤'),
    door(slot(0), [], slot(0)),
    door(slot(1), showsVersion ? [versionSeg(version)] : [], slot(1)),
    door(slot(2), [], slot(2)),
  ]
}

/** `row` centered in `columns`, the odd space after it. */
function inColumnFloor(row: Row, columns: number): Row {
  const room = columns - rowWidth(row)
  const before = Math.floor(room / 2)
  const blank = (count: number) => (count > 0 ? [seg(' '.repeat(count), ARCADE.line)] : [])

  return [...blank(before), ...row, ...blank(room - before)]
}

/** A coin slot in the base line (tier M): [|]. */
const baseSlot: Row = [line('['), seg('|', ARCADE.ink, true), line(']')]

/**
 * The rows under the screen's bottom border: the deck, the coin door and the
 * base. `keys` are the deck's keys, the MENU key a Button; `hints` the base's
 * words, longest first; in tier S the base holds the MENU Button, if any, and
 * the version.
 */
export function deckRows(
  cabinet: Cabinet,
  keys: readonly DeckKey[],
  hints: readonly Row[],
  version: string,
): Row[] {
  const { width, tier } = cabinet
  const bottom = edge(width, '└', '─', '┘')

  if (tier === 'S') {
    // The keys that are Buttons, the last (MENU) with its label; where they
    // do not all fit, MENU alone.
    const live = keys.filter(one => one.button || one.buttons)
    const menu = live[live.length - 1]
    if (!menu) return [bottom]
    const labelled: Row = [...keySeg(menu), seg(` ${menu.label}`, ARCADE.ink, true)].map(one => ({
      ...one,
      button: one.button ?? menu.button,
    }))
    const all = live.map(one =>
      padded(one === menu ? labelled : one.hotkey ? hotkeySeg(one, seg(one.label, ARCADE.ink, true)) : keySeg(one)),
    )
    const ends = { lead: 1, tail: 1 }

    return [
      firstFit(
        bottom,
        spread(width, ['└', '┘'], '─', [...all, padded([versionSeg(version)])], ends),
        ...(live.length > 1 ? [spread(width, ['└', '┘'], '─', all, ends)] : []),
        spread(width, ['└', '┘'], '─', [padded(labelled), padded([versionSeg(version)])], ends),
        spread(width, ['└', '┘'], '─', [padded(labelled)], ends),
        spread(width, ['└', '┘'], '─', [bare(labelled)], { lead: 0, tail: 0 }),
      ),
    ]
  }

  if (tier === 'M') {
    const ends = { lead: 1, tail: 1 }
    const words = [...hints.filter(one => one.length > 0)]
    const base = firstFit(
      bottom,
      ...words.map(text =>
        spread(width, ['└', '┘'], '─', [bare(baseSlot), padded([...text, seg(' · ', ARCADE.dim), versionSeg(version)]), bare(baseSlot)], ends),
      ),
      spread(width, ['└', '┘'], '─', [bare(baseSlot), padded([versionSeg(version)]), bare(baseSlot)], ends),
      spread(width, ['└', '┘'], '─', [bare(baseSlot), bare(baseSlot)], ends),
    )

    return [deckLine(cabinet, keys), base]
  }

  const base = firstFit(bottom, ...hints.map(text => spread(width, ['└', '┘'], '─', [padded(text)], 'center')))

  return [...deckColumns(cabinet, keys), ...coinDoor(cabinet, version), base]
}

// The menu's screen.

/** A game as the menu lists it. */
export type MenuGame = {
  readonly id: string
  readonly title: string
  readonly blurb: string
  readonly isReady: boolean
  /** What the row ends with: "HI 00120" or "SOON". */
  readonly tag: string
  /** The digit that picks it, where it has one. */
  readonly hotkey?: string
}

/** The key of a game's row Button. */
export const gameButton = (id: string) => `game:${id}`

/** A menu row: "1: SNAKE ......... HI 00120", the Button drawing "1: ". */
function gameRow(cabinet: Cabinet, game: MenuGame): Row {
  const { width, inner } = cabinet
  const button = gameButton(game.id)
  const hotkey: Seg[] = game.hotkey
    ? [{ text: `${game.hotkey}: `, color: ARCADE.line, hotkey: game.hotkey, button }]
    : []
  // One space before, two after, as the walls have them.
  const room = inner - 3 - rowWidth(hotkey)
  const name = game.title.toUpperCase()
  const nameColor = game.isReady ? ARCADE.ink : ARCADE.dim
  const tagColor = game.isReady ? ARCADE.line : ARCADE.dim
  const tags = [game.tag, game.tag.replace(/^HI /, ''), '']

  const label: Seg[] = []
  for (const tag of tags) {
    const dots = room - name.length - tag.length - 2
    if (tag && dots < 2) continue
    label.push(seg(name.slice(0, room), nameColor, game.isReady))
    if (tag) label.push(seg(' ', ARCADE.line), seg('.'.repeat(dots), ARCADE.dim), seg(' ', ARCADE.line), seg(tag, tagColor))
    break
  }

  return walled(width, [seg(' ', ARCADE.line), ...hotkey, ...label.map(one => ({ ...one, button }))])
}

/** `text` cut to `columns` at the last whole word. */
function words(text: string, columns: number) {
  if (text.length <= columns) return text
  const cut = text.slice(0, columns + 1)
  const space = cut.lastIndexOf(' ')

  return (space > 0 ? cut.slice(0, space) : text.slice(0, columns)).replace(/[,;:]$/, '')
}

/**
 * The menu's screen, `cabinet.screenRows` rows inside the walls: the games,
 * then INSERT COIN, centered top to bottom. Where it is short, the gap goes
 * first, then FREE PLAY, INSERT COIN and the blurbs.
 */
export function menuScreen(cabinet: Cabinet, games: readonly MenuGame[]): Row[] {
  const { width, inner, screenRows } = cabinet
  const blank = walled(width)
  const blurb = (game: MenuGame) => walled(width, [seg(`    ${words(game.blurb, inner - 6)}`, ARCADE.dim)])
  const insert = walled(width, [seg('INSERT COIN', ARCADE.ink, true)], 'center')
  const free = walled(width, [seg('FREE PLAY', ARCADE.dim)], 'center')

  const list = (withBlurbs: boolean) =>
    games.flatMap(game => [gameRow(cabinet, game), ...(withBlurbs && game.isReady ? [blurb(game)] : [])])
  const layouts: Row[][] = [
    [...list(true), blank, blank, insert, free],
    [...list(true), blank, insert, free],
    [...list(true), blank, insert],
    [...list(true)],
    [...list(false)],
  ]
  const content = layouts.find(one => one.length <= screenRows) ?? list(false).slice(0, screenRows)
  const room = screenRows - content.length
  const above = Math.floor(room / 2)

  return [
    ...Array.from({ length: above }, () => blank),
    ...content,
    ...Array.from({ length: room - above }, () => blank),
  ]
}

/** A screen of words alone, centered top to bottom: COMING SOON, or where a game plays. */
export function messageScreen(cabinet: Cabinet, lines: readonly Row[]): Row[] {
  const { width, screenRows } = cabinet
  const content = lines.slice(0, screenRows).map(text => walled(width, text, 'center'))
  const room = screenRows - content.length
  const above = Math.floor(room / 2)
  const blank = walled(width)

  return [
    ...Array.from({ length: above }, () => blank),
    ...content,
    ...Array.from({ length: room - above }, () => blank),
  ]
}

// A pane too small for the cabinet.

/** The narrowest pane the cabinet fits: the narrowest screen and its two walls. */
export const MIN_COLUMNS = MIN_CELLS * CELL_COLUMNS + 2
/** The shortest pane the cabinet fits: the shortest screen and tier S's three border rows. */
export const MIN_ROWS = MIN_SCREEN_ROWS + CHROME_ROWS.S

/** Whether the cabinet does not fit a pane this size. */
export const isTooSmall = (columns: number, rows: number) => columns < MIN_COLUMNS || rows < MIN_ROWS

/** A pane size something needs, in columns and rows. */
export type Need = { readonly columns: number; readonly rows: number }
/** What a too-small screen says it is: in full, and where that does not fit. */
export type Titles = { readonly full: string; readonly short: string }

const CABINET_NEED: Need = { columns: MIN_COLUMNS, rows: MIN_ROWS }
const PANE_TOO_SMALL: Titles = { full: 'PANE TOO SMALL', short: 'TOO SMALL' }

/** `row` centered in `width` columns, the spare column on the right. */
function centered(width: number, row: Row): Row {
  const kept = cut(row, width)
  const room = width - rowWidth(kept)
  const before = Math.floor(room / 2)
  const pad = (columns: number) => (columns > 0 ? [seg(' '.repeat(columns), ARCADE.line)] : [])

  return [...pad(before), ...kept, ...pad(room - before)]
}

/** `text` broken between words into lines of at most `columns`, or undefined where a word is longer. */
function wrap(text: string, columns: number): string[] | undefined {
  const lines: string[] = []
  for (const word of text.split(' ')) {
    if (word.length > columns) return undefined
    const last = lines[lines.length - 1]
    if (last !== undefined && last.length + 1 + word.length <= columns) lines[lines.length - 1] = `${last} ${word}`
    else lines.push(word)
  }

  return lines
}

/** Lines of one color, or undefined where `lines` is. */
const painted = (lines: string[] | undefined, color: string, bold = false): Row[] | undefined =>
  lines?.map(text => [seg(text, color, bold)])

/** `rows`, or undefined where any is wider than `columns`. */
const within = (rows: Row[], columns: number): Row[] | undefined =>
  rows.every(row => rowWidth(row) <= columns) ? rows : undefined

/**
 * The words of a too-small screen for a pane `columns` by `rows`, as groups
 * of lines at most `width` wide, richest first: the title, the size it needs
 * and has, what to do.
 */
function tooSmallWords(
  columns: number,
  rows: number,
  width: number,
  isLit: boolean,
  isBare: boolean,
  needed: Need = CABINET_NEED,
  titleTexts: Titles = PANE_TOO_SMALL,
) {
  const isNarrow = columns < needed.columns
  const isShort = rows < needed.rows
  const titleColor = isLit ? ARCADE.title : ARCADE.unlit
  const need: Row = [seg('NEED', ARCADE.dim), seg(` ${needed.columns}×${needed.rows}`, ARCADE.text)]
  const side = (value: number, isMissing: boolean) =>
    isMissing ? seg(String(value), ARCADE.danger, true) : seg(String(value), ARCADE.text)
  const now: Row = [seg('NOW ', ARCADE.dim), side(columns, isNarrow), seg('×', ARCADE.text), side(rows, isShort)]
  const advice = `MAKE THE WINDOW ${isNarrow && isShort ? 'BIGGER' : isNarrow ? 'WIDER' : 'TALLER'}`

  const spacedTitle = spaced(titleTexts.full)
  const titles = {
    full:
      spacedTitle.length <= width
        ? [[seg(spacedTitle, titleColor, true)]]
        : painted(wrap(titleTexts.full, width), titleColor, true),
    short: painted(wrap(titleTexts.short, width), titleColor, true),
  }
  const infos = {
    now: within([[...need, seg(' · ', ARCADE.dim), ...now]], width) ?? within([need, now], width),
    need: within([need], width),
  }
  const adviceRows = {
    // With no frame to hold ESC CHAT, the advice line takes it where it fits.
    withChat: isBare ? within([hint(advice, 'ESC CHAT')], width) : undefined,
    full: painted(wrap(advice, width), ARCADE.dim),
    short: within([[seg('ENLARGE IT', ARCADE.dim)]], width),
  }

  // What gives way first: NOW, then the advice shortens; on a short pane the
  // advice goes before the title shortens.
  return [
    [titles.full, infos.now, adviceRows.withChat],
    [titles.full, infos.now, adviceRows.full],
    [titles.full, infos.need, adviceRows.full],
    [titles.full, infos.need, adviceRows.short],
    [titles.full, infos.now, []],
    [titles.short, infos.need, adviceRows.short],
    [titles.full, infos.need, []],
    [titles.short, infos.need, []],
    [titles.short, [], []],
  ]
}

/** The groups as lines, with blank lines between all, after the title alone, or none: richest first. */
function spacings(groups: (Row[] | undefined)[]): Row[][] {
  if (groups.some(one => one === undefined)) return []
  const [title, ...rest] = (groups as Row[][]).filter(one => one.length > 0)
  if (!title) return []
  const blank: Row = []
  const joined = (between: boolean) => rest.flatMap(group => (between ? [blank, ...group] : group))

  return [
    [...title, ...joined(true)],
    [...title, ...(rest.length > 0 ? [blank] : []), ...joined(false)],
    [...title, ...joined(false)],
  ]
}

/**
 * What the pane shows when the cabinet does not fit (`isTooSmall`): that it
 * is too small, the size it needs and its size now, the missing side in red,
 * and what to do. `rows` rows, each `columns` wide.
 *
 * From 5 rows it sits in tier S's frame: SIDE QUEST and the version on top
 * where they fit, ESC CHAT at the bottom. From 2 to 4 rows the lines stand
 * alone; on one row, one line. Where room runs out the blank lines go first,
 * then NOW, then the advice shortens, PANE TOO SMALL becomes TOO SMALL, and
 * the advice goes. Lines break between words. The title blinks with `isLit`.
 */
export function tooSmallRows(columns: number, rows: number, version: string, isLit = true): Row[] {
  if (columns < 1 || rows < 1) return []
  const titleColor = isLit ? ARCADE.title : ARCADE.unlit
  const blankRow = centered(columns, [])

  if (rows === 1) {
    const need = [seg('NEED', ARCADE.dim), seg(` ${MIN_COLUMNS}×${MIN_ROWS}`, ARCADE.text)]
    const title = (text: string) => seg(text, titleColor, true)
    const line =
      [[title('TOO SMALL'), seg(' · ', ARCADE.dim), ...need], [title('TOO SMALL')], [title('SMALL')]].find(
        one => rowWidth(one) <= columns,
      ) ?? [title('SMALL')]

    return [centered(columns, line)]
  }

  const fill = (lines: Row[], room: number, draw: (line: Row) => Row, blank: Row) => {
    const above = Math.floor((room - lines.length) / 2)
    return [
      ...Array.from({ length: above }, () => blank),
      ...lines.map(draw),
      ...Array.from({ length: room - lines.length - above }, () => blank),
    ]
  }

  if (rows >= 5 && columns >= 6) {
    const inner = columns - 2
    const lines = tooSmallWords(columns, rows, inner - 2, isLit, false)
      .flatMap(spacings)
      .find(one => one.length <= rows - 2)
    if (lines) {
      const top =
        spread(
          columns,
          ['╒', '╕'],
          '═',
          [padded([seg(spaced('Side Quest'), ARCADE.ink, true)]), padded([versionSeg(version)])],
          { lead: 1, tail: 1 },
        ) ?? edge(columns, '╒', '═', '╕')
      const bottom =
        spread(columns, ['└', '┘'], '─', [padded([seg('ESC CHAT', ARCADE.dim)])], 'center') ??
        edge(columns, '└', '─', '┘')

      return [top, ...fill(lines, rows - 2, line => walled(columns, line, 'center'), walled(columns)), bottom]
    }
  }

  const lines = tooSmallWords(columns, rows, columns, isLit, true)
    .flatMap(spacings)
    .find(one => one.length <= rows) ?? [[seg('SMALL', titleColor, true)]]

  return fill(lines, rows, line => centered(columns, line), blankRow)
}

/**
 * A game's screen when the pane holds the cabinet but not what the game has
 * in play: `cabinet.screenRows` rows inside the walls, centered top to
 * bottom, saying so as the too-small screen does, with the size `need`s and
 * the pane's size now, `columns` by `rows`.
 */
export function tooSmallScreen(
  cabinet: Cabinet,
  columns: number,
  rows: number,
  need: Need,
  titles: Titles,
  isLit = true,
): Row[] {
  const { width, inner, screenRows } = cabinet
  const lines = tooSmallWords(columns, rows, inner - 2, isLit, false, need, titles)
    .flatMap(spacings)
    .find(one => one.length <= screenRows) ?? [[seg(titles.short, isLit ? ARCADE.title : ARCADE.unlit, true)]]
  const above = Math.floor((screenRows - lines.length) / 2)
  const blank = walled(width)

  return [
    ...Array.from({ length: above }, () => blank),
    ...lines.map(line => walled(width, line, 'center')),
    ...Array.from({ length: screenRows - lines.length - above }, () => blank),
  ]
}
