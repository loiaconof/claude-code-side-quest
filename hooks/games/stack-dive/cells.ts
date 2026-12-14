// Stack Dive drawn in the terminal, a tile TILE_W by TILE_H cells: each thing
// the symbol most like its drawing on the desktop (glyphs.ts), in the tile's
// top left cell (you and a monster take three cells across, two down); walls and corridors are lines from one tile's corner to the next, as
// the desktop's neon lines. The map (L) packs two tiles in a cell instead: an
// upper half block, `▀`, its text color the upper tile and its background the
// lower one.
//
// Everything here is pure: from a run and the cabinet, rows of colored runs
// (cabinet.ts's Row), each exactly as wide as the cabinet.

import { ARCADE } from '../../arcade'
import { seg, walled } from '../../cabinet'
import type { Cabinet, Row, Seg } from '../../cabinet'
import { ITEMS, monsterHp, SLOTS } from './content'
import { inRoom, tileAt } from './level'
import { isSeen, marks, sight } from './rules'
import type { Mark, Monster, Run } from './rules'
import {
  ARROWS,
  CORRIDOR_LINES,
  doorChar,
  EMPTY_SLOT_SIGN,
  FLOOR_SIGN,
  HERO_FIGURE,
  HERO_SIGN,
  HP_EMPTY,
  HP_FULL,
  HP_NOTCHES,
  hpNotches,
  ITEM_NAMES,
  ITEM_SIGNS,
  MONSTER_FIGURES,
  MONSTER_SIGNS,
  monsterColor,
  RING,
  STAIRS_NAME,
  STAIRS_SIGN,
  TRAP_NAMES,
  TRAP_SIGNS,
  WALL_LINES,
  ZOMBIE_DOWN_FIGURE,
  ZOMBIE_DOWN_SIGN,
} from './glyphs'
import type { Sign } from './glyphs'

/** One cell drawn as a character of its own (a mark's number) instead of two pixels. */
export type Glyph = { readonly char: string; readonly color: string; readonly background: string }

/** A picture: rows of colors, and characters over some cells, keyed "column,row". */
export type Picture = { readonly pixels: string[][]; readonly glyphs: Map<string, Glyph> }

/** A tile as drawn: its character, colors and weight. */
export type Cell = { char: string; color: string; background?: string; bold?: boolean }

const BLANK: Cell = { char: ' ', color: ARCADE.screen }

const cellOf = (sign: Sign, color = sign.color): Cell => ({ char: sign.char, color, ...(sign.bold ? { bold: true } : {}) })

/** The sides of (x, y) that reach a tile `reaches` takes, seen by the hero, as bits: up 1, right 2, down 4, left 8. */
function sides(run: Run, x: number, y: number, reaches: (x: number, y: number) => boolean): number {
  const at = (dx: number, dy: number) => isSeen(run, x + dx, y + dy) && reaches(x + dx, y + dy)
  return (at(0, -1) ? 1 : 0) | (at(1, 0) ? 2 : 0) | (at(0, 1) ? 4 : 0) | (at(-1, 0) ? 8 : 0)
}

const isDoor = (run: Run, x: number, y: number) => ['+', '%'].includes(tileAt(run.level, x, y))
const isWallish = (run: Run, x: number, y: number) => tileAt(run.level, x, y) === '#' || isDoor(run, x, y)
const isPath = (run: Run, x: number, y: number) => tileAt(run.level, x, y) === '=' || isDoor(run, x, y)

/** Whether the door at (x, y) is shut: the treasure room's, or DEADLOCK's while it seals its room. */
function isShut(run: Run, x: number, y: number): boolean {
  if (tileAt(run.level, x, y) === '%') return !run.treasureOpen
  const boss = run.level.rooms[run.level.bossRoom]
  return run.sealed && !!boss && inRoom(boss, x, y)
}

/** A tile's size in cells: as wide as tall on a screen, where a cell is about twice as tall as wide, is 4 by 2. */
export const TILE_W = 4
export const TILE_H = 2

/** A tile as drawn: its TILE_W by TILE_H cells, rows of columns. */
export type Block = Cell[][]

const blankBlock = (): Block => Array.from({ length: TILE_H }, () => Array.from({ length: TILE_W }, () => BLANK))

/** The cells after the tile's own, to its right (row 0) or below it (column 0), each given its character. */
function lineRight(block: Block, color: string, char: (step: number, last: boolean) => string) {
  for (let column = 1; column < TILE_W; column++) block[0]![column] = { char: char(column, column === TILE_W - 1), color }
}
function lineDown(block: Block, color: string, char: (step: number, last: boolean) => string) {
  for (let row = 1; row < TILE_H; row++) block[row]![0] = { char: char(row, row === TILE_H - 1), color }
}

const doorColor = (run: Run, x: number, y: number, lit: boolean) =>
  isShut(run, x, y) ? ARCADE.danger : lit ? ARCADE.title : ARCADE.dim

/** Whether the door at (x, y) is in a wall that runs across, walls on its left and right. */
const isAcross = (run: Run, x: number, y: number) => tileAt(run.level, x - 1, y) === '#' || tileAt(run.level, x + 1, y) === '#'

/**
 * The level's own tile at (x, y), as the hero knows it: lit where in sight,
 * dimmed where only remembered. Its top left cell is the tile's own; the cells
 * to its right and those below carry the lines that go on to the next tile.
 * A door is a gap with a post on each side, as on the desktop: `─┤ ├─`.
 */
function groundBlock(run: Run, x: number, y: number, lit: boolean): Block {
  const block = blankBlock()
  const seen = (dx: number, dy: number) => isSeen(run, x + dx, y + dy)
  switch (tileAt(run.level, x, y)) {
    case '#': {
      const color = lit ? ARCADE.line : ARCADE.dim
      block[0]![0] = { char: WALL_LINES[sides(run, x, y, (ax, ay) => isWallish(run, ax, ay))]!, color }
      if (seen(1, 0) && isWallish(run, x + 1, y)) {
        const door = isDoor(run, x + 1, y)
        lineRight(block, color, (_, last) => (door && last ? '┤' : '─'))
        if (door) block[0]![TILE_W - 1] = { ...block[0]![TILE_W - 1]!, color: doorColor(run, x + 1, y, lit) }
      }
      if (seen(0, 1) && isWallish(run, x, y + 1)) {
        const door = isDoor(run, x, y + 1)
        lineDown(block, color, (_, last) => (door && last ? '┴' : '│'))
        if (door) block[TILE_H - 1]![0] = { ...block[TILE_H - 1]![0]!, color: doorColor(run, x, y + 1, lit) }
      }
      return block
    }
    case '=': {
      const color = ARCADE.dim
      block[0]![0] = { char: CORRIDOR_LINES[sides(run, x, y, (ax, ay) => isPath(run, ax, ay))]!, color }
      if (seen(1, 0) && isPath(run, x + 1, y)) lineRight(block, color, () => '┄')
      if (seen(0, 1) && isPath(run, x, y + 1)) lineDown(block, color, () => '┆')
      return block
    }
    case '+':
    case '%': {
      const color = doorColor(run, x, y, lit)
      const across = isAcross(run, x, y)
      if (isShut(run, x, y)) block[0]![0] = { char: doorChar(across, true), color }
      if (across) {
        if (seen(1, 0) && tileAt(run.level, x + 1, y) === '#') {
          lineRight(block, lit ? ARCADE.line : ARCADE.dim, step => (step === 1 ? '├' : '─'))
          block[0]![1] = { ...block[0]![1]!, color }
        }
        if (seen(0, 1) && tileAt(run.level, x, y + 1) === '=') lineDown(block, ARCADE.dim, () => '┆')
      } else {
        if (seen(0, 1) && tileAt(run.level, x, y + 1) === '#') {
          lineDown(block, lit ? ARCADE.line : ARCADE.dim, step => (step === 1 ? '┬' : '│'))
          block[1]![0] = { ...block[1]![0]!, color }
        }
        if (seen(1, 0) && tileAt(run.level, x + 1, y) === '=') lineRight(block, ARCADE.dim, () => '┄')
      }
      return block
    }
    case '>':
      drawLabeled(block, STAIRS_SIGN, STAIRS_NAME, lit ? STAIRS_SIGN.color : ARCADE.dim)
      return block
    case '.':
      if (lit) block[0]![0] = cellOf(FLOOR_SIGN)
      return block
    default:
      return block
  }
}

/** Where things are, for drawing: marks by tile. */
export type Scene = { readonly visible: Set<number>; readonly marks: Map<number, Mark[]> }

export function sceneOf(run: Run): Scene {
  const visible = sight(run)
  const byTile = new Map<number, Mark[]>()
  for (const mark of marks(run)) {
    const at = mark.y * run.level.width + mark.x
    byTile.set(at, [...(byTile.get(at) ?? []), mark])
  }

  return { visible, marks: byTile }
}

/** Tile (x, y) as TILE_W by TILE_H cells: the ground, what lies on it, who stands there, and the plans that reach it. */
export function tileBlock(run: Run, scene: Scene, x: number, y: number): Block {
  const inside = x >= 0 && y >= 0 && x < run.level.width && y < run.level.height
  if (!inside || !isSeen(run, x, y)) return groundBlock(run, -1, -1, false)

  const at = y * run.level.width + x
  const lit = scene.visible.has(at)
  const block = groundBlock(run, x, y, lit)
  const put = (cell: Cell) => {
    block[0]![0] = cell
  }
  const trap = run.traps.find(one => one.x === x && one.y === y && one.shown)
  if (trap) drawLabeled(block, TRAP_SIGNS[trap.kind], TRAP_NAMES[trap.kind], lit ? TRAP_SIGNS[trap.kind].color : ARCADE.dim)
  const loot = run.loot.find(one => one.x === x && one.y === y)
  if (loot) drawLabeled(block, ITEM_SIGNS[loot.what], ITEM_NAMES[loot.what], lit ? ITEM_SIGNS[loot.what].color : ARCADE.dim)
  if (!lit) return block

  const monster = run.monsters.find(one => one.x === x && one.y === y)
  if (monster) drawMonster(block, monster, run.depth)
  const isHero = run.hero.x === x && run.hero.y === y
  if (isHero) drawHero(block)

  // The plans: an arrow where a monster goes, a ring where it lands; the
  // whole tile red where it hits, the damage in its top right cell, clear of
  // the one standing there.
  const here = scene.marks.get(at) ?? []
  const isTaken = !!monster || isHero
  for (const mark of here) {
    if (isTaken || (mark.kind !== 'move' && mark.kind !== 'jump' && mark.kind !== 'spawn')) continue
    const color = mark.later ? ARCADE.dim : monsterColor(mark.who)
    put(mark.kind === 'move' ? { char: ARROWS[mark.dir], color, bold: !mark.later } : { char: RING, color })
  }
  const damage = here.reduce((sum, one) => sum + (one.kind === 'hit' && !one.later ? one.damage : 0), 0)
  const fill = (background: string, color: string) =>
    block.forEach(row => row.forEach((cell, column) => (row[column] = { ...cell, color, background })))
  if (here.some(one => one.kind === 'freeze' && !one.later)) fill(ARCADE.line, ARCADE.screen)
  if (damage > 0) {
    fill(ARCADE.danger, ARCADE.ink)
    block[0]![TILE_W - 1] = { char: damage > 9 ? '+' : String(damage), color: ARCADE.ink, background: ARCADE.danger, bold: true }
  }

  return block
}

/**
 * A thing on the ground in its tile: its symbol in the middle of the top row,
 * its name in three letters below, both in `color`.
 */
function drawLabeled(block: Block, sign: Sign, name: string, color: string) {
  block[0]![0] = BLANK
  block[0]![1] = { char: sign.char, color, ...(sign.bold ? { bold: true } : {}) }
  block[0]![2] = BLANK
  for (const [column, char] of [...name].entries()) block[1]![column] = { char, color }
}

/**
 * A monster in its tile: its figure across the top row, in its color, and the
 * bar of its HP below, a notch a third of its HP at full. A zombie on the
 * ground sleeps, its bar empty.
 */
function drawMonster(block: Block, monster: Monster, depth: number) {
  const isDown = monster.down > 0
  const sign = isDown ? ZOMBIE_DOWN_SIGN : MONSTER_SIGNS[monster.kind]
  const look = { color: sign.color, ...(sign.bold ? { bold: true } : {}) }
  const figure = [...(isDown ? ZOMBIE_DOWN_FIGURE : MONSTER_FIGURES[monster.kind])]
  figure.forEach((char, column) => (block[0]![column] = { char, ...look }))
  drawBar(block, isDown ? 0 : monster.hp, monsterHp(monster.kind, depth), sign.color)
}

/** You in your tile: your face over your cape, in white (HERO_FIGURE). */
function drawHero(block: Block) {
  HERO_FIGURE.forEach((line, row) =>
    [...line].forEach((char, column) => (block[row]![column] = char === ' ' ? BLANK : { ...cellOf(HERO_SIGN), char })),
  )
}

/** An HP bar across the tile's second row: full notches in `color`, the rest dim. */
function drawBar(block: Block, hp: number, max: number, color: string) {
  const full = hpNotches(hp, max)
  for (let column = 0; column < HP_NOTCHES; column++) {
    block[1]![column] = column < full ? { char: HP_FULL, color } : { char: HP_EMPTY, color: ARCADE.unlit }
  }
}

/** Cells as a row of segments, runs of one look merged. */
function cellsRow(cells: readonly Cell[]): Seg[] {
  const row: Seg[] = []
  for (const cell of cells) {
    const last = row[row.length - 1]
    const bold = cell.bold ?? false
    if (last && last.color === cell.color && last.background === cell.background && (last.bold ?? false) === bold) {
      row[row.length - 1] = { ...last, text: last.text + cell.char }
    } else {
      row.push({ text: cell.char, color: cell.color, ...(cell.background ? { background: cell.background } : {}), ...(bold ? { bold } : {}) })
    }
  }

  return row
}

/** Pixels two rows at a time as cells: runs of one look merged into one segment. */
export function cellRows(picture: Picture): Seg[][] {
  const { pixels, glyphs } = picture
  const rows: Seg[][] = []
  for (let top = 0; top < pixels.length; top += 2) {
    const upper = pixels[top]!
    const lower = pixels[top + 1] ?? upper.map(() => ARCADE.screen)
    const row: Seg[] = []
    const push = (one: Seg) => {
      const last = row[row.length - 1]
      if (last && last.color === one.color && last.background === one.background && last.bold === one.bold) {
        row[row.length - 1] = { ...last, text: last.text + one.text }
      } else {
        row.push(one)
      }
    }
    upper.forEach((up, column) => {
      const glyph = glyphs.get(`${column},${top / 2}`)
      if (glyph) return push({ text: glyph.char, color: glyph.color, background: glyph.background, bold: true })
      const down = lower[column]!
      // One color in both halves: a space on that background, colored alike so runs merge.
      if (up === down) return push(up === ARCADE.screen ? seg(' ', ARCADE.screen) : { text: ' ', color: up, background: up })
      push({ text: '▀', color: up, ...(down === ARCADE.screen ? {} : { background: down }) })
    })
    rows.push(row)
  }

  return rows
}

const odd = (count: number) => Math.max(1, count % 2 === 1 ? count : count - 1)

/** The tiles the camera shows across and down in a screen `columns` by `rows` cells: TILE_W by TILE_H cells a tile, an odd count each way. */
export function viewSize(columns: number, rows: number) {
  return { across: odd(Math.floor(columns / TILE_W)), down: odd(Math.floor(rows / TILE_H)) }
}

/** The camera's top left tile: the hero centered, held at the level's edges. */
export function cameraAt(run: Run, across: number, down: number) {
  const place = (hero: number, view: number, size: number) =>
    size <= view ? -Math.floor((view - size) / 2) : Math.max(0, Math.min(size - view, hero - Math.floor(view / 2)))

  return { x: place(run.hero.x, across, run.level.width), y: place(run.hero.y, down, run.level.height) }
}

/** The camera's rows: `across` by `down` tiles around the hero, TILE_W by TILE_H cells each. */
export function viewRows(run: Run, across: number, down: number): Seg[][] {
  const scene = sceneOf(run)
  const corner = cameraAt(run, across, down)

  return Array.from({ length: down }, (_, ty) => {
    const blocks = Array.from({ length: across }, (_, tx) => tileBlock(run, scene, corner.x + tx, corner.y + ty))
    return Array.from({ length: TILE_H }, (_, line) => cellsRow(blocks.flatMap(block => block[line]!)))
  }).flat()
}

// The slots, over the camera.

/** What a slot says beside its sign: a weapon's or an armor's bonus, E for the item to use. */
function slotLabel(slot: (typeof SLOTS)[number], item: keyof typeof ITEMS | null): Seg | undefined {
  if (!item) return undefined
  if (slot === 'weapon' || slot === 'armor') return seg(`+${ITEMS[item].bonus}`, ARCADE.title, true)
  if (slot === 'item') return seg('E', ARCADE.ink, true)
  return undefined
}

/** The five slots in one row, each its sign and what it adds, or none where they do not fit. */
export function slotRow(run: Run, columns: number): Row | undefined {
  const slots = SLOTS.map(slot => {
    const item = run.hero[slot]
    const sign = item ? ITEM_SIGNS[item] : EMPTY_SLOT_SIGN
    const label = slotLabel(slot, item)
    return [seg(sign.char, sign.color, true), ...(label ? [label] : [])]
  })
  const width = slots.reduce((sum, one) => sum + one.reduce((total, part) => total + part.text.length, 0), 0)
  const gap = [3, 2, 1].find(one => width + one * (slots.length - 1) <= columns)
  if (gap === undefined) return undefined

  return slots.flatMap((one, index) => (index === 0 ? one : [seg(' '.repeat(gap), ARCADE.screen), ...one]))
}

/**
 * The screen of play, `cabinet.screenRows` rows inside the walls: the slots
 * over the camera, where there is room for both.
 */
export function playRows(run: Run, cabinet: Cabinet): Row[] {
  const { width, inner, screenRows } = cabinet
  const slots = screenRows >= 8 ? slotRow(run, inner) : undefined
  const room = screenRows - (slots ? 1 : 0)
  const { across, down } = viewSize(inner, room)
  const body = [...(slots ? [slots] : []), ...viewRows(run, across, down)]
  const spare = screenRows - body.length
  const above = Math.floor(spare / 2)

  return [
    ...Array.from({ length: above }, () => walled(width)),
    ...body.map(row => walled(width, row, 'center')),
    ...Array.from({ length: spare - above }, () => walled(width)),
  ]
}

/** The map: every tile the hero has seen, a pixel each; the hero's place blinks white. */
export function mapRows(run: Run, cabinet: Cabinet): Row[] {
  const { width, inner, screenRows } = cabinet
  const { level } = run
  const visible = sight(run)
  const across = Math.min(level.width, inner)
  const down = Math.min(level.height, screenRows * 2)
  const place = (hero: number, view: number, size: number) => Math.max(0, Math.min(size - view, hero - Math.floor(view / 2)))
  const x0 = place(run.hero.x, across, level.width)
  const y0 = place(run.hero.y, down, level.height)
  const pixels: string[][] = []
  for (let y = y0; y < y0 + down; y++) {
    const row: string[] = []
    for (let x = x0; x < x0 + across; x++) {
      row.push(mapPixel(run, visible, x, y))
    }
    pixels.push(row)
  }
  const body = cellRows({ pixels, glyphs: new Map() })
  const spare = screenRows - body.length
  const above = Math.floor(spare / 2)

  return [
    ...Array.from({ length: above }, () => walled(width)),
    ...body.map(row => walled(width, row, 'center')),
    ...Array.from({ length: spare - above }, () => walled(width)),
  ]
}

/** One tile of the map as one pixel. */
export function mapPixel(run: Run, visible: Set<number>, x: number, y: number): string {
  if (run.hero.x === x && run.hero.y === y) return ARCADE.ink
  if (!isSeen(run, x, y)) return ARCADE.screen
  const at = y * run.level.width + x
  if (visible.has(at) && run.monsters.some(one => one.x === x && one.y === y)) return ARCADE.accent
  const loot = run.loot.find(one => one.x === x && one.y === y)
  if (loot) return loot.what === 'bits' ? ARCADE.title : loot.what === 'key' ? ARCADE.title : ARCADE.go
  if (run.traps.some(one => one.x === x && one.y === y && one.shown)) return ARCADE.danger
  switch (tileAt(run.level, x, y)) {
    case '#':
      return ARCADE.dim
    case '.':
      return ARCADE.unlit
    case '=':
      return ARCADE.unlit
    case '+':
      return ARCADE.title
    case '%':
      return run.treasureOpen ? ARCADE.title : ARCADE.danger
    case '>':
      return ARCADE.line
    default:
      return ARCADE.screen
  }
}
