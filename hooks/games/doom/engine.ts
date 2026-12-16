// Freedoom's engine: the Doom engine (vendor/doomgeneric, GPL-2.0) built as
// WebAssembly (tools/doom/build.sh), run in the hooks module. This file
// starts it and drives it; it needs nothing of the mod's `$`, so the
// register module compiles the binary and reads the IWAD, and hands both in.
//
// The engine has no system of its own: the few WASI calls its C library makes
// are answered here (output kept for an error message, the time, random
// bytes; no files, no arguments, no environment), and any other answers
// "not supported". It ends by calling `proc_exit` (the player quit, or an
// error), which throws here and leaves the engine dead.
//
// Every call into it runs against a deadline: its waits call `env.check`,
// which throws past the deadline, so a tick that never ends unwinds.

/** How long one call may take before it is cut short, in milliseconds. */
export const TICK_BUDGET_MS = 250
/** How long starting may take: inflating the IWAD and loading the first level. */
export const START_BUDGET_MS = 20_000

/** The frame's size in pixels, as the engine was built (`DOOMGENERIC_RESX` by `RESY`). */
export const SCREEN_WIDTH = 320
export const SCREEN_HEIGHT = 200

/** What the cabinet's border shows, read from the engine after a tick. */
export type DoomStatus = {
  /** Whether a level is being played: not an intermission, the finale or the demos. */
  inLevel: boolean
  episode: number
  map: number
  health: number
  armor: number
  /** The ready weapon's ammo, or undefined for one that needs none. */
  ammo: number | undefined
  /** Whether the engine's own menu is open. */
  inMenu: boolean
}

/** A frame: 320 by 200 pixels row by row, each an index in `palette`, 256 colors as 0x00RRGGBB. */
export type Frame = { readonly pixels: Uint8Array; readonly palette: Uint32Array }

/** How the engine ended: the player quit (exit 0), or it stopped, and why. */
export type Ended = { readonly isQuit: boolean; readonly reason: string }

export type Engine = {
  /** Runs the tics due by `nowMs` (the mod's clock); true when a new frame was drawn. */
  tick: (nowMs: number) => boolean
  /** The engine's own clock, in milliseconds, which its waits move on: where the mod's starts. */
  now: () => number
  /** A key pressed or let go, as a Doom key code (see keys.ts). */
  key: (pressed: boolean, code: number) => void
  /** Every column drawn (true), or each one two pixels wide, the engine's start: from the next frame on. */
  detail: (high: boolean) => void
  /** The last frame drawn. Valid until the next call. */
  frame: () => Frame
  status: () => DoomStatus
  /** How the engine ended, once it has: quit, or stopped with its last error. */
  readonly ended: Ended | undefined
}

type Exports = {
  memory: WebAssembly.Memory
  _initialize: () => void
  sq_alloc: (size: number) => number
  sq_free: (pointer: number) => void
  sq_inflate: (source: number, sourceLength: number, length: number) => number
  sq_start: (wad: number, length: number, skill: number) => void
  sq_tick: (ms: number) => void
  sq_now: () => number
  sq_key: (pressed: number, code: number) => void
  sq_pixels: () => number
  sq_palette: () => number
  sq_frames: () => number
  sq_in_level: () => number
  sq_episode: () => number
  sq_map: () => number
  sq_health: () => number
  sq_armor: () => number
  sq_ammo: () => number
  sq_menu: () => number
  sq_detail: (high: number) => void
}

/** Thrown by `proc_exit`: the engine ended, and will run no more. */
class Exit extends Error {
  readonly code: number

  constructor(code: number) {
    super(`exit ${code}`)
    this.code = code
  }
}

/** Thrown by `env.check` past the deadline. */
class OutOfTime extends Error {}

const WASI_SUCCESS = 0
const WASI_EBADF = 8
const WASI_ENOENT = 44
const WASI_ENOSYS = 52

/** How much of the engine's error output is kept: enough for its last error. */
const KEPT_OUTPUT = 4000

/**
 * Starts the engine on the IWAD: `deflated` is the zlib stream of
 * hooks/games/doom/freedoom1.wad.z, `length` its size inflated.
 *
 * @param module the compiled hooks/games/doom/engine.wasm
 * @param skill 0 to 4, as Doom's menu lists them; 2 is "hurt me plenty"
 * @param now the time in milliseconds, for deadlines (performance.now)
 */
export async function startEngine(
  module: WebAssembly.Module,
  deflated: Uint8Array,
  length: number,
  skill: number,
  now: () => number,
): Promise<Engine> {
  // Its errors, on stderr. Its stdout is buffered and comes out at the end, so it says nothing of why.
  let errors = ''
  let ended: Ended | undefined
  let deadline = Number.POSITIVE_INFINITY
  let exports: Exports | undefined

  const memory = () => new DataView(exports!.memory.buffer)
  const bytes = () => new Uint8Array(exports!.memory.buffer)
  const keep = (text: string) => {
    errors = (errors + text).slice(-KEPT_OUTPUT)
  }

  const wasi: Record<string, (...args: never[]) => number> = {
    fd_write: (fd: number, iovs: number, count: number, written: number) => {
      const view = memory()
      let total = 0
      for (let index = 0; index < count; index++) {
        const pointer = view.getUint32(iovs + index * 8, true)
        const size = view.getUint32(iovs + index * 8 + 4, true)
        if (fd === 2) keep(new TextDecoder().decode(bytes().subarray(pointer, pointer + size)))
        total += size
      }
      view.setUint32(written, total, true)

      return WASI_SUCCESS
    },
    clock_time_get: (_id: number, _precision: bigint, time: number) => {
      memory().setBigUint64(time, BigInt(Math.round(now() * 1e6)), true)

      return WASI_SUCCESS
    },
    random_get: (pointer: number, size: number) => {
      crypto.getRandomValues(bytes().subarray(pointer, pointer + size))

      return WASI_SUCCESS
    },
    args_sizes_get: (count: number, size: number) => {
      memory().setUint32(count, 0, true)
      memory().setUint32(size, 0, true)

      return WASI_SUCCESS
    },
    args_get: () => WASI_SUCCESS,
    environ_sizes_get: (count: number, size: number) => {
      memory().setUint32(count, 0, true)
      memory().setUint32(size, 0, true)

      return WASI_SUCCESS
    },
    environ_get: () => WASI_SUCCESS,
    fd_prestat_get: () => WASI_EBADF,
    fd_prestat_dir_name: () => WASI_EBADF,
    path_open: () => WASI_ENOENT,
    fd_close: () => WASI_SUCCESS,
    proc_exit: (code: number) => {
      throw new Exit(code)
    },
  }

  const imports: Record<string, Record<string, unknown>> = { env: {}, wasi_snapshot_preview1: {} }
  for (const one of WebAssembly.Module.imports(module)) {
    if (one.kind !== 'function') continue
    if (one.module === 'env' && one.name === 'check') {
      imports.env!.check = () => {
        if (now() > deadline) throw new OutOfTime('out of time')
      }
    } else if (one.module === 'wasi_snapshot_preview1') {
      imports.wasi_snapshot_preview1![one.name] = wasi[one.name] ?? (() => WASI_ENOSYS)
    } else {
      throw new Error(`the engine imports ${one.module}.${one.name}, which nothing gives`)
    }
  }

  const instance = await WebAssembly.instantiate(module, imports)
  exports = instance.exports as unknown as Exports
  const engine = exports

  /** Runs one call into the engine within `budget`; once it throws, the engine is dead. */
  function run<T>(budget: number, call: () => T): T | undefined {
    if (ended !== undefined) return undefined
    deadline = now() + budget
    try {
      return call()
    } catch (error) {
      const last = errors.trim().split('\n').slice(-3).join(' ').trim()
      if (error instanceof Exit) {
        ended = error.code === 0 ? { isQuit: true, reason: '' } : { isQuit: false, reason: last || error.message }
      } else {
        const message = error instanceof Error ? error.message : String(error)
        ended = { isQuit: false, reason: last ? `${message}: ${last}` : message }
      }

      return undefined
    } finally {
      deadline = Number.POSITIVE_INFINITY
    }
  }

  run(START_BUDGET_MS, () => {
    engine._initialize()
    const source = engine.sq_alloc(deflated.length)
    if (source === 0) throw new Error('no memory for the IWAD')
    bytes().set(deflated, source)
    const wad = engine.sq_inflate(source, deflated.length, length)
    engine.sq_free(source)
    if (wad === 0) throw new Error('the IWAD does not inflate')
    engine.sq_start(wad, length, skill)
  })

  return {
    tick: (nowMs: number) => {
      // The engine's clock may have run ahead of the mod's, in waits: no tic is due yet.
      if (ended !== undefined || nowMs < engine.sq_now()) return false
      const before = engine.sq_frames()
      run(TICK_BUDGET_MS, () => engine.sq_tick(Math.floor(nowMs)))

      return ended === undefined && engine.sq_frames() !== before
    },
    now: () => engine.sq_now(),
    key: (pressed: boolean, code: number) => {
      if (ended === undefined) engine.sq_key(pressed ? 1 : 0, code)
    },
    detail: (high: boolean) => {
      if (ended === undefined) engine.sq_detail(high ? 1 : 0)
    },
    frame: () => ({
      pixels: new Uint8Array(engine.memory.buffer, engine.sq_pixels(), SCREEN_WIDTH * SCREEN_HEIGHT),
      palette: new Uint32Array(engine.memory.buffer, engine.sq_palette(), 256),
    }),
    status: () => {
      const ammo = engine.sq_ammo()

      return {
        inLevel: engine.sq_in_level() !== 0,
        episode: engine.sq_episode(),
        map: engine.sq_map(),
        health: engine.sq_health(),
        armor: engine.sq_armor(),
        ammo: ammo < 0 ? undefined : ammo,
        inMenu: engine.sq_menu() !== 0,
      }
    },
    get ended() {
      return ended
    },
  }
}
