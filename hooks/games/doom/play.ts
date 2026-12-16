// Freedoom in the pane: the engine of this session, its clock, its keys and
// its frames. The engine lives here, in the hooks module, not in a drawing:
// the pane moving or opening again redraws it, and the game goes on where it
// was.
//
// The register module calls in: `showDoom` from each drawing of Freedoom's
// screen (the view's size, and whether the pane holds the keys),
// `hideDoom` from a drawing of any other screen, `pressDoom` from `ui.key`.
//
// While shown with the keys, a clock runs the engine every Doom tic and
// paints each new frame into the mounted `Raster` with `$.ui.blit`: no
// redraw. The game's own clock moves as far as the real one did since the run
// before, at most four tics, so a pane without the keys pauses it, and a late
// run costs frames, not speed. A redraw comes only when the top border's
// numbers change, or the engine stops.

import type { EngineInterface, Timer } from 'claude-code'

import { startEngine } from './engine'
import type { DoomStatus, Ended, Engine } from './engine'
import { blankWords, frameWords, wantsDetail, wordsBase64 } from './frame'
import type { View } from './frame'
import { DOOM_KEYS, press, release } from './keys'
import type { Held } from './keys'
import { WAD_LENGTH } from './wad'

/** One of Doom's tics: the game runs 35 a second. */
export const TIC_MS = 1000 / 35
/**
 * How many tics each run of the clock plays, as it is meant to come. The
 * engine draws one frame a run, and the mod paints it: one tic a run shows
 * up to 35 frames a second, as many as Doom draws.
 */
export const TICS_PER_RUN = 1
/** How often the clock runs the engine. */
export const TICK_MS = Math.floor(TIC_MS * TICS_PER_RUN)
/**
 * The most game time one run plays. A run moves the game's clock as far as
 * the time since the run before, as a timer comes late on a busy machine and
 * the game would slow down with it; past this the game waits instead of
 * jumping ahead.
 */
export const MOST_PER_RUN_MS = TIC_MS * 4
/** The skill a game starts at: "hurt me plenty", the third of Doom's five. */
const SKILL = 2
/** How much of the IWAD one read takes: `$.fs.read` returns at most 4 MiB. */
const READ_BYTES = 3 * 1024 * 1024

/** Where Freedoom stands: not started, loading, playing, or stopped (quit, or an error). */
export type DoomPhase = 'off' | 'loading' | 'ready' | 'ended'

type Session = {
  phase: DoomPhase
  engine?: Engine
  /** Why it stopped, once it has. */
  ended?: Ended
  held: Held
  /** The game's clock, in milliseconds: it runs only while the game is shown with the keys. */
  clock: number
  /** When the run before was, by `$.clock`; undefined after a pause. */
  lastRun?: number
  /** Whether a run waits for the time: the next one is skipped until it is done. */
  isStepping: boolean
  timer?: Timer
  /** The engine compiled: once a session, again only after a reload. */
  module?: WebAssembly.Module
  /** The site and key of the mounted Raster, and its size. */
  site?: { requestId: string; key: string }
  view?: View
  /** Whether the engine draws every column: it starts drawing every other one. */
  isDetailed: boolean
  /** The latest frame's cells, for the view as it is. */
  words?: Uint32Array
  status?: DoomStatus
  isRunning: boolean
  isBlitting: boolean
  /** How many times the view was drawn: a blit refused for an older drawing says nothing of this one. */
  drawings: number
  /** Draws the pane again: from a timer of its own, as a redraw asked from a drawing's own work is not. */
  redraw?: () => void
}

const session: Session = {
  phase: 'off',
  held: [],
  clock: 0,
  isStepping: false,
  isRunning: false,
  isBlitting: false,
  isDetailed: false,
  drawings: 0,
}

/** Where Freedoom stands, why it stopped, and the numbers for the top border. */
export const doomPhase = () => session.phase
export const doomEnded = () => session.ended
export const doomStatus = () => session.status

/** The cells the Raster mounts with: the latest frame, or blank. */
export function doomCells(view: View): string {
  const sameView = session.view && session.view.columns === view.columns && session.view.rows === view.rows
  return wordsBase64(sameView && session.words ? session.words : blankWords(view))
}

/** Bytes from standard base64. */
function fromBase64(text: string): Uint8Array {
  const native = (Uint8Array as unknown as { fromBase64?: (text: string) => Uint8Array }).fromBase64
  if (native) return native(text)
  const binary = atob(text)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index)

  return bytes
}

/** Reads the IWAD's zlib stream, by parts. */
async function readWad($: EngineInterface): Promise<Uint8Array> {
  const path = `${$.plugin.root}/hooks/games/doom/freedoom1.wad.z`
  const { size } = await $.fs.stat(path)
  const bytes = new Uint8Array(size)
  for (let offset = 0; offset < size; offset += READ_BYTES) {
    const { base64 } = (await $.fs.read(path, { as: 'bytes', offset, length: READ_BYTES })) as { base64: string }
    bytes.set(fromBase64(base64), offset)
  }

  return bytes
}

/**
 * Compiles the engine. An older Claude Code has no `$.wasm`: the call throws a
 * TypeError there, said plainly, and the rest of the mod plays on.
 */
async function compileEngine($: EngineInterface): Promise<WebAssembly.Module> {
  try {
    return await $.wasm.compile('./engine.wasm')
  } catch (error) {
    if (error instanceof TypeError) throw new Error('needs a newer Claude Code')
    throw error
  }
}

/** Where Freedoom stands now; the pane is drawn again to show it. */
function become(phase: DoomPhase) {
  session.phase = phase
  session.redraw?.()
}

/** Starts the engine: once, then again after it stopped. The pane is drawn again when it is ready, or failed. */
export async function startDoom($: EngineInterface): Promise<void> {
  if (session.phase === 'loading' || session.phase === 'ready') return
  session.redraw = () => void $.clock.after(0, () => $.ui.invalidate('ui.render'))
  become('loading')
  session.ended = undefined
  session.status = undefined
  session.words = undefined
  session.held = []
  session.clock = 0
  try {
    session.module ??= await compileEngine($)
    const module = session.module
    const wad = await readWad($)
    const engine = await startEngine(module, wad, WAD_LENGTH, SKILL, () => performance.now())
    if (engine.ended !== undefined) {
      session.ended = engine.ended
      become('ended')
    } else {
      session.engine = engine
      session.isDetailed = false
      session.status = engine.status()
      session.clock = engine.now()
      become('ready')
    }
  } catch (error) {
    session.ended = { isQuit: false, reason: error instanceof Error ? error.message : String(error) }
    become('ended')
  }
}

/**
 * Freedoom's screen is drawn: the Raster mounted at `site`, `view` cells big,
 * and whether the pane holds the keys. Starts the clock where it stood still.
 */
export function showDoom($: EngineInterface, site: { requestId: string; key: string }, view: View, hasKeys: boolean) {
  const sameView = session.view && session.view.columns === view.columns && session.view.rows === view.rows
  // A new size shows the last frame at once, in its cells: paused, no run would paint it.
  if (!sameView) session.words = session.engine ? frameWords(session.engine.frame(), view) : undefined
  session.site = site
  session.view = view
  session.isRunning = hasKeys
  session.drawings++
  if (session.phase === 'ready' && !session.timer) session.timer = $.clock.every(TICK_MS, () => step($))
}

/** Another screen is drawn: the clock stops, and the keys held are let go. */
export function hideDoom() {
  session.timer?.cancel()
  session.timer = undefined
  session.isRunning = false
  session.lastRun = undefined
  for (const one of session.held) session.engine?.key(false, one.code)
  session.held = []
}

/** A key of Freedoom's, as `ui.key` names it; false for a key it does not play. */
export function pressDoom(key: string): boolean {
  const code = DOOM_KEYS[key]
  if (code === undefined || session.phase !== 'ready' || !session.engine) return false
  const isHeld = session.held.some(one => one.code === code)
  session.held = press(session.held, code, session.clock)
  // A key down for a new press. In Doom's menus, for a repeat too, so each
  // press moves them; in play a repeat only holds the key on, as a key that
  // toggles (the map, the pause) would toggle again.
  if (!isHeld || session.status?.inMenu) session.engine.key(true, code)

  return true
}

const sameStatus = (one: DoomStatus | undefined, other: DoomStatus) =>
  one !== undefined && (Object.keys(other) as (keyof DoomStatus)[]).every(key => one[key] === other[key])

/** One run of the clock: it reads the time, then plays. One at a time. */
function step($: EngineInterface) {
  if (session.isStepping) return
  session.isStepping = true
  void $.clock
    .now()
    .then(now => play($, now))
    .catch(() => {
      session.isRunning = false
    })
    .finally(() => {
      session.isStepping = false
    })
}

/** A run at `now`: the game's clock moved on, the keys let go, the tics due, the frame painted. */
function play($: EngineInterface, now: number) {
  const { engine } = session
  if (!engine || session.phase !== 'ready' || !session.isRunning) {
    session.lastRun = undefined
    return
  }
  const since = session.lastRun === undefined ? TIC_MS * TICS_PER_RUN : now - session.lastRun
  session.lastRun = now
  session.clock += Math.min(Math.max(since, 0), MOST_PER_RUN_MS)

  const { held, up } = release(session.held, session.clock)
  session.held = held
  for (const code of up) engine.key(false, code)

  // A view wider than the engine's low detail asks for every column; each change resets the engine's view, so only on a change.
  const isDetailed = session.view !== undefined && wantsDetail(session.view)
  if (isDetailed !== session.isDetailed) {
    engine.detail(isDetailed)
    session.isDetailed = isDetailed
  }
  const drew = engine.tick(session.clock)
  if (engine.ended !== undefined) {
    session.ended = engine.ended
    session.engine = undefined
    hideDoom()
    become('ended')
    return
  }

  const status = engine.status()
  if (!sameStatus(session.status, status)) {
    session.status = status
    $.ui.invalidate('ui.render')
  }

  const { view, site } = session
  if (!drew || !view || !site || session.isBlitting) return
  session.words = frameWords(engine.frame(), view)
  session.isBlitting = true
  // Refused (the pane closed, or a resize on its way): stand still until the view is drawn again,
  // unless it was drawn again while the blit was on its way.
  const drawings = session.drawings
  const refused = () => {
    if (session.drawings === drawings) session.isRunning = false
  }
  $.ui
    .blit({ ...site, cells: wordsBase64(session.words), columns: view.columns, rows: view.rows })
    .then(result => {
      if (result.deny) refused()
    })
    .catch(refused)
    .finally(() => {
      session.isBlitting = false
    })
}
