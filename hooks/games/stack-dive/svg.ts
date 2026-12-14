// Stack Dive drawn where the pane draws Svg (the desktop app, VS Code, the
// mobile apps): our own neon line drawings, as the cabinet's lines are. Walls
// are lines between wall tiles, corridors dashed, everyone a drawing of ours.
//
// Pure: from a run, the Svg source, under the element's 131072 characters.

import { ARCADE } from '../../arcade'
import { ITEMS, SLOTS } from './content'
import type { ItemId } from './content'
import { cameraAt, sceneOf } from './cells'
import { inRoom, tileAt } from './level'
import { isSeen } from './rules'
import type { Run } from './rules'
import { monsterColor, SCROLL_COLOR } from './glyphs'

const { ink: INK, line: LINE, dim: DIM, title: TITLE, accent: ACCENT, go: GO, danger: DANGER, text: TEXT } = ARCADE
const UNLIT = ARCADE.unlit
const SCREEN = ARCADE.screen

/** The drawings, on a 16-unit square (bosses on 32). */
const DRAW: Readonly<Record<string, string>> = {
  hero: `<circle cx="8" cy="4" r="2.2" stroke="${INK}"/><path d="M8 6.5V10.5M4.5 8H11M8 10.5L5.5 14.5M8 10.5L10.5 14.5" stroke="${LINE}"/><rect x="11.6" y="6" width="1.6" height="4" fill="${INK}" stroke="none"/>`,
  bug: `<g stroke="${ACCENT}"><ellipse cx="8" cy="9.6" rx="3.2" ry="4"/><circle cx="8" cy="4.2" r="1.6"/><path d="M8 5.8V13.6M4.8 8L2 6.5M4.8 10H2M4.8 12L2 13.5M11.2 8L14 6.5M11.2 10H14M11.2 12L14 13.5M7 3L5.6 1.3M9 3L10.4 1.3"/></g>`,
  glitch: `<g stroke="${TITLE}"><path d="M2 3.5H9M10.5 3.5H12.5M5 6.5H14M1.5 9.5H8.5M10 9.5H11.5M6 12.5H13.5"/><rect x="2.5" y="11.5" width="2" height="2"/></g>`,
  null: `<g stroke="${TEXT}"><path d="M3 14V7.5A5 5 0 0 1 13 7.5V14L11.3 12.6L9.6 14L8 12.6L6.4 14L4.7 12.6Z"/><circle cx="8" cy="8" r="2"/><path d="M6.2 10.1L9.8 5.9"/></g>`,
  zombie: `<g stroke="${GO}"><circle cx="6.5" cy="4" r="2"/><path d="M7 6L8 10.5M7.5 7.4H13M7.7 9H12.4M8 10.5L6 14.5M8 10.5L10.5 14M11 1.4H13.6L11 4H13.6"/></g>`,
  down: `<g stroke="${DIM}"><circle cx="3.5" cy="11" r="1.8"/><path d="M5.5 11H13M8 11L9 8.5M11 11L12 13.5"/></g>`,
  drop: `<path d="M8 3C8 3 4 8 4 10.5A4 4 0 0 0 12 10.5C12 8 8 3 8 3Z" stroke="${DANGER}"/>`,
  patch: `<g stroke="${GO}"><rect x="2.5" y="5.8" width="11" height="4.6" rx="2.3" transform="rotate(-45 8 8.1)"/><path d="M6.9 8.1h.1M8 7h.1M9.1 8.1h.1M8 9.2h.1" stroke="${INK}"/></g>`,
  scroll: `<path d="M4 2H10L13 5V14H4ZM10 2V5H13M6 8H11M6 10.4H11M6 12.6H9" stroke="currentColor"/>`,
  fork: `<path d="M5 2V6.5A3 3 0 0 0 11 6.5V2M8 2V14.5" stroke="${INK}"/>`,
  pipe: `<path d="M4.5 2.5H11.5M4.5 13.5H11.5M6.5 2.5V13.5M9.5 2.5V13.5" stroke="${INK}"/>`,
  kill9: `<path d="M9.5 1.5L4 9H8L6.5 14.5L12 7H8Z" stroke="${DANGER}"/>`,
  firewall: `<path d="M8 1.8L13 3.8V8C13 11 10.8 13.2 8 14.4C5.2 13.2 3 11 3 8V3.8Z" stroke="${LINE}"/><path d="M8 11.6C6.4 11.6 5.8 10 6.6 8.6C7 9.4 7.5 9.6 7.6 8.4C7.8 7.2 8.6 6.4 9.2 6C9 7.4 10.4 8.2 10 9.8C9.7 10.9 8.9 11.6 8 11.6Z" stroke="${DANGER}"/>`,
  sandbox: `<path d="M3 5H13L11.5 14H4.5Z" stroke="${LINE}"/><path d="M5 9.5Q8 8 11 9.5" stroke="${TITLE}"/>`,
  container: `<g stroke="${GO}"><rect x="2" y="4" width="12" height="9" rx="1"/><path d="M5.5 4V13M8 4V13M10.5 4V13"/></g>`,
  profiler: `<g stroke="${LINE}"><path d="M1.5 8Q8 1.5 14.5 8Q8 14.5 1.5 8Z"/><circle cx="8" cy="8" r="2.2" stroke="${ACCENT}"/></g>`,
  mutex: `<g stroke="${TITLE}"><path d="M5 7V5A3 3 0 0 1 11 5V7"/><rect x="3.5" y="7" width="9" height="7" rx="1.5"/></g>`,
  map: `<path d="M2 3.5L6 2L10 3.5L14 2V12.5L10 14L6 12.5L2 14ZM6 2V12.5M10 3.5V14" stroke="${LINE}"/>`,
  key: `<g stroke="${TITLE}"><circle cx="5" cy="8" r="3"/><path d="M8 8H14.5M12 8V11M14.5 8V10.5"/></g>`,
  bits: `<g stroke="${TITLE}"><circle cx="8" cy="8" r="5.5"/><path d="M7 6L8.3 5V11M6.6 11H10"/></g>`,
  stairs: `<path d="M2 3H5V6.5H8.5V10H12V13.5H14.5" stroke="${INK}"/>`,
  segfault: `<path d="M4 4L12 12M12 4L4 12" stroke="${DANGER}"/>`,
  jump: `<path d="M3 13H13M4 13L12 10.5L4 8L12 5.5L4 3" stroke="${ACCENT}"/>`,
  lock: `<path d="M5 3V13M11 3V13M3 6H13M3 10H13" stroke="${TITLE}"/>`,
  empty: `<rect x="2" y="2" width="12" height="12" rx="1.5" stroke="${UNLIT}" stroke-dasharray="2 2.5"/>`,
  // The bosses.
  deadlock: `<g stroke="${DANGER}"><path d="M10 14V9.5A6 6 0 0 1 22 9.5V14"/><rect x="5.5" y="14" width="21" height="15" rx="2.5"/><path d="M10 18.5L14 20M22 18.5L18 20M12.6 21.4h.1M19.4 21.4h.1"/><circle cx="16" cy="24.2" r="1.6"/><path d="M16 25.8V27.6"/></g>`,
  leak: `<path d="M2 5H14V3H19V5H30M2 9H14V11H19V9H30" stroke="${DIM}"/><g stroke="${DANGER}"><path d="M16.5 11C16.5 11 8.5 19.5 8.5 23.5A8 8 0 0 0 24.5 23.5C24.5 19.5 16.5 11 16.5 11Z"/><path d="M13 22L15 23M20 22L18 23M13.4 25.6Q16.5 23.8 19.6 25.6"/></g>`,
  race: `<g stroke="${DANGER}"><circle cx="16" cy="18" r="7"/><path d="M11 13L4 5M4 5H9M4 5V10M21 13L28 5M28 5H23M28 5V10M12 24.5L10 29.5M20 24.5L22 29.5"/><path d="M13 16.5h.1M19 16.5h.1M12.5 21L14.2 20L16 21L17.8 20L19.5 21"/></g>`,
}
const BIG = new Set(['deadlock', 'leak', 'race'])


const STROKE = 'fill="none" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"'
const GLOW =
  '<filter id="glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="0.6" result="b"/>' +
  '<feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>'

/** The drawings each Svg uses, as symbols. */
function symbols(names: ReadonlySet<string>): string {
  const out: string[] = []
  for (const name of names) {
    const box = BIG.has(name) ? 32 : 16
    out.push(`<symbol id="${name}" viewBox="0 0 ${box} ${box}" overflow="visible"><g ${STROKE}>${DRAW[name]}</g></symbol>`)
  }

  return `<defs>${GLOW}${out.join('')}</defs>`
}

const round = (value: number) => Math.round(value * 10) / 10

/** A drawing of `name` filling the square at (x, y) of side `size`. */
function use(used: Set<string>, name: string, x: number, y: number, size: number, color?: string) {
  used.add(name)
  const tint = color ? ` color="${color}"` : ''

  return `<use href="#${name}" x="${round(x)}" y="${round(y)}" width="${round(size)}" height="${round(size)}"${tint}/>`
}

const itemDrawing = (item: ItemId | 'bits') => (item in SCROLL_COLOR ? 'scroll' : item)

/** Svg units a terminal cell stands for: the box keeps a cell's shape, twice as tall as wide. */
export const CELL_UNITS = { across: 8, down: 16 } as const

const SLOT_BAND = 2 * CELL_UNITS.down

/** The screen of play: the slots over the camera, in `columns` by `rows` cells. */
export function playSvg(run: Run, columns: number, rows: number): string {
  const width = columns * CELL_UNITS.across
  const height = rows * CELL_UNITS.down
  const used = new Set<string>()
  const band = rows >= 12 ? SLOT_BAND : 0
  const parts: string[] = []
  if (band > 0) parts.push(slotBand(run, used, width))

  // The camera: 11 tiles down, as on the canvas (13 by 11 in tier M), never
  // smaller than 16 units; an odd count each way.
  const u = Math.max(16, (height - band) / 11)
  const odd = (count: number) => Math.max(1, count % 2 === 1 ? count : count - 1)
  const across = odd(Math.floor(width / u))
  const down = odd(Math.floor((height - band) / u))
  const left = (width - across * u) / 2
  const top = band + (height - band - down * u) / 2
  parts.push(view(run, used, { across, down, u, left, top, isMap: false }))

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" height="100%" ` +
    `preserveAspectRatio="xMidYMid meet" role="img" aria-label="The rooms around the hero">` +
    `${symbols(used)}<rect width="${width}" height="${height}" fill="${SCREEN}"/>${parts.join('')}</svg>`
  )
}

/** The five slots, a drawing each and what it adds. */
function slotBand(run: Run, used: Set<string>, width: number): string {
  const size = 22
  const each = width / SLOTS.length
  const out: string[] = []
  SLOTS.forEach((slot, index) => {
    const item = run.hero[slot]
    const x = index * each + (each - size - 20) / 2
    const y = (SLOT_BAND - size) / 2
    out.push(item ? use(used, itemDrawing(item), x, y, size, SCROLL_COLOR[item]) : use(used, 'empty', x, y, size))
    const words = !item
      ? ''
      : slot === 'weapon' || slot === 'armor'
        ? `+${ITEMS[item].bonus}`
        : slot === 'item'
          ? 'E'
          : ''
    if (words) {
      out.push(
        `<text x="${round(x + size + 4)}" y="${round(y + size / 2 + 4)}" fill="${slot === 'item' ? INK : TITLE}" ` +
          `font-family="monospace" font-size="11" font-weight="700">${words}</text>`,
      )
    }
  })

  return `<g ${STROKE} filter="url(#glow)">${out.join('')}</g>`
}

/** Where the tiles go: `across` by `down` of `u` units from (left, top); the map draws the whole level, with no plans. */
type Frame = { across: number; down: number; u: number; left: number; top: number; isMap: boolean }

/** The camera's tiles as lines and drawings. */
function view(run: Run, used: Set<string>, frame: Frame): string {
  const { across, down, u, left, top, isMap } = frame
  const { level } = run
  const scene = sceneOf(run)
  const corner = cameraAt(run, across, down)
  const inside = (x: number, y: number) => x >= corner.x && y >= corner.y && x < corner.x + across && y < corner.y + down
  const centre = (x: number, y: number) => [left + (x - corner.x) * u + u / 2, top + (y - corner.y) * u + u / 2] as const
  const lit = (x: number, y: number) => scene.visible.has(y * level.width + x)
  const boss = level.rooms[level.bossRoom]
  const isDoorTile = (x: number, y: number) => tileAt(level, x, y) === '+' || tileAt(level, x, y) === '%'
  const shut = (x: number, y: number) =>
    tileAt(level, x, y) === '%' ? !run.treasureOpen : run.sealed && !!boss && inRoom(boss, x, y)

  const thing = isMap ? u * 1.5 : u
  const walls: string[] = []
  const faint: string[] = []
  const things: string[] = []
  const line = (list: string[], x1: number, y1: number, x2: number, y2: number, stroke: string, extra = '') =>
    list.push(`<path d="M${round(x1)} ${round(y1)}L${round(x2)} ${round(y2)}" stroke="${stroke}"${extra}/>`)

  for (let y = corner.y - 1; y <= corner.y + down; y++) {
    for (let x = corner.x - 1; x <= corner.x + across; x++) {
      if (!isSeen(run, x, y)) continue
      const near = inside(x, y) || inside(x + 1, y) || inside(x, y + 1)
      if (!near) continue
      const tile = tileAt(level, x, y)
      // The room in sight lit; the rooms seen before dimmed, as on the canvas.
      const color = lit(x, y) ? LINE : DIM
      const [ax, ay] = centre(x, y)
      if (tile === '#') {
        for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
          if (tileAt(level, x + dx, y + dy) === '#' && isSeen(run, x + dx, y + dy)) {
            const [bx, by] = centre(x + dx, y + dy)
            line(walls, ax, ay, bx, by, color)
          }
        }
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          if (isDoorTile(x + dx, y + dy)) line(walls, ax, ay, ax + (dx * u) / 2, ay + (dy * u) / 2, color)
        }
      } else if (isDoorTile(x, y) && inside(x, y)) {
        const across = tileAt(level, x - 1, y) === '#' || tileAt(level, x + 1, y) === '#'
        const h = u / 2
        const t = u * 0.15
        const d = across
          ? `M${round(ax - h)} ${round(ay - t)}V${round(ay + t)}M${round(ax + h)} ${round(ay - t)}V${round(ay + t)}`
          : `M${round(ax - t)} ${round(ay - h)}H${round(ax + t)}M${round(ax - t)} ${round(ay + h)}H${round(ax + t)}`
        walls.push(`<path d="${d}" stroke="${shut(x, y) ? DANGER : lit(x, y) || isMap ? TITLE : DIM}"/>`)
        if (shut(x, y)) line(walls, ax - u * 0.2, ay - u * 0.2, ax + u * 0.2, ay + u * 0.2, DANGER)
      } else if (tile === '.' && inside(x, y) && lit(x, y) && !isMap) {
        faint.push(`<path d="M${round(ax)} ${round(ay)}h.1" stroke="${UNLIT}" stroke-width="1.6"/>`)
      }
      if (tile === '=' || isDoorTile(x, y)) {
        for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
          const other = tileAt(level, x + dx, y + dy)
          if (!isSeen(run, x + dx, y + dy) || !(other === '=' || isDoorTile(x + dx, y + dy))) continue
          if (tile !== '=' && other !== '=') continue
          const [bx, by] = centre(x + dx, y + dy)
          const dash = isMap ? `${round(u * 0.19)} ${round(u * 0.31)}` : `${round(u * 0.09)} ${round(u * 0.19)}`
          line(faint, ax, ay, bx, by, DIM, ` stroke-dasharray="${dash}"`)
        }
      }
      if (tile === '>' && inside(x, y)) things.push(use(used, 'stairs', ax - thing / 2, ay - thing / 2, thing))
    }
  }

  // What lies about, then who moves. A thing fills its tile, as on the canvas;
  // on the map it is drawn half again as big, so it reads at that scale.
  const dim = (on: boolean, drawn: string) => (on || isMap ? drawn : `<g opacity="0.35">${drawn}</g>`)
  for (const trap of run.traps) {
    if (!trap.shown || !inside(trap.x, trap.y) || !isSeen(run, trap.x, trap.y)) continue
    const [ax, ay] = centre(trap.x, trap.y)
    things.push(dim(lit(trap.x, trap.y), use(used, trap.kind, ax - thing / 2, ay - thing / 2, thing)))
  }
  for (const loot of run.loot) {
    if (!inside(loot.x, loot.y) || !isSeen(run, loot.x, loot.y)) continue
    const [ax, ay] = centre(loot.x, loot.y)
    const color = loot.what === 'bits' ? undefined : SCROLL_COLOR[loot.what]
    things.push(dim(lit(loot.x, loot.y), use(used, itemDrawing(loot.what), ax - thing / 2, ay - thing / 2, thing, color)))
  }
  for (const monster of run.monsters) {
    if (isMap || !inside(monster.x, monster.y) || !lit(monster.x, monster.y)) continue
    const [ax, ay] = centre(monster.x, monster.y)
    const big = BIG.has(monster.kind)
    const size = big ? u * 1.5 : thing
    const name = monster.down > 0 ? 'down' : monster.kind
    things.push(use(used, name, ax - size / 2, ay - size / 2, size))
  }
  {
    const [ax, ay] = centre(run.hero.x, run.hero.y)
    const size = isMap ? u * 1.75 : u
    things.push(use(used, 'hero', ax - size / 2, ay - size / 2, size))
    if (isMap) things.push(`<circle cx="${round(ax)}" cy="${round(ay)}" r="${round(u * 1.06)}" stroke="${INK}" stroke-dasharray="${round(u / 4)} ${round(u / 4)}"/>`)
    else if (run.hero.shield > 0) things.push(`<circle cx="${round(ax)}" cy="${round(ay)}" r="${round(u * 0.55)}" stroke="${INK}" stroke-dasharray="2 2"/>`)
  }

  // The plans: an arrow where each goes, a ring where it lands, red where it hits.
  const plans: string[] = []
  const hits = new Map<string, number>()
  for (const [at, list] of isMap ? [] : scene.marks) {
    const x = at % level.width
    const y = Math.floor(at / level.width)
    if (!inside(x, y)) continue
    const [ax, ay] = centre(x, y)
    for (const mark of list) {
      const color = mark.later ? DIM : mark.kind === 'hit' || mark.kind === 'freeze' ? DANGER : monsterColor(mark.who)
      if (mark.kind === 'move') {
        const from = { up: [0, 1], down: [0, -1], left: [1, 0], right: [-1, 0] }[mark.dir]
        const [fx, fy] = [ax + from[0]! * u * 0.45, ay + from[1]! * u * 0.45]
        const [tx, ty] = [ax - from[0]! * u * 0.15, ay - from[1]! * u * 0.15]
        const side = [from[1]!, -from[0]!]
        const head = `M${round(tx + from[0]! * 4 + side[0]! * 3.5)} ${round(ty + from[1]! * 4 + side[1]! * 3.5)}L${round(tx)} ${round(ty)}L${round(tx + from[0]! * 4 - side[0]! * 3.5)} ${round(ty + from[1]! * 4 - side[1]! * 3.5)}`
        plans.push(`<path d="M${round(fx)} ${round(fy)}L${round(tx)} ${round(ty)}${head}" stroke="${color}"${mark.later ? ' stroke-dasharray="2 2"' : ''}/>`)
      } else if (mark.kind === 'jump' || mark.kind === 'spawn') {
        plans.push(`<circle cx="${round(ax)}" cy="${round(ay)}" r="${round(u * 0.32)}" stroke="${color}" stroke-dasharray="2 2.5"/>`)
      } else if (mark.kind === 'freeze' && !mark.later) {
        plans.push(`<rect x="${round(ax - u / 2 + 1)}" y="${round(ay - u / 2 + 1)}" width="${u - 2}" height="${u - 2}" rx="3" stroke="${LINE}"/>`)
      } else if (mark.kind === 'hit' && !mark.later) {
        hits.set(`${x},${y}`, (hits.get(`${x},${y}`) ?? 0) + mark.damage)
      }
    }
  }
  for (const [where, damage] of hits) {
    const [x, y] = where.split(',').map(Number) as [number, number]
    const [ax, ay] = centre(x, y)
    plans.push(
      `<rect x="${round(ax - u / 2 + 1)}" y="${round(ay - u / 2 + 1)}" width="${u - 2}" height="${u - 2}" rx="3" stroke="${DANGER}"/>` +
        `<circle cx="${round(ax + u / 2 - 2)}" cy="${round(ay - u / 2 + 2)}" r="5" fill="${DANGER}" stroke="none"/>` +
        `<text x="${round(ax + u / 2 - 2)}" y="${round(ay - u / 2 + 5.5)}" fill="${INK}" font-family="monospace" font-size="9" ` +
        `font-weight="700" text-anchor="middle" stroke="none">${damage > 9 ? '+' : damage}</text>`,
    )
  }

  return (
    `<g ${STROKE}>${faint.join('')}</g>` +
    `<g ${STROKE} filter="url(#glow)">${walls.join('')}${things.join('')}${plans.join('')}</g>`
  )
}

/** The map: the whole level seen so far, in the lines of play, the hero ringed. */
export function mapSvg(run: Run, columns: number, rows: number): string {
  const { level } = run
  const width = columns * CELL_UNITS.across
  const height = rows * CELL_UNITS.down
  const u = Math.min(width / level.width, height / level.height)
  const left = (width - level.width * u) / 2
  const top = (height - level.height * u) / 2
  const used = new Set<string>()
  const drawn = view(run, used, { across: level.width, down: level.height, u, left, top, isMap: true })

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" height="100%" ` +
    `preserveAspectRatio="xMidYMid meet" role="img" aria-label="The map of what the hero has seen">` +
    `${symbols(used)}<rect width="${width}" height="${height}" fill="${SCREEN}"/>${drawn}</svg>`
  )
}
