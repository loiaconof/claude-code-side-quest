import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderElement, Timer } from 'claude-code'

import type { DiveBest, DiveRun, Screen, SnakeBest, SnakeKeys } from '../types'
import { ARCADE, BLINK_MS, scoreText } from './arcade'
import { NO_KEYS, burstKeys, drawnWith, editKey, isBurst, isEcho, isPanesBurst, keyName } from './burst'
import type { Heard, PaneKeys } from './burst'
import {
  cabinetFor,
  deckRows,
  gameButton,
  hint,
  isTooSmall,
  marqueeRows,
  menuScreen,
  messageScreen,
  screenBottom,
  screenTop,
  seg,
  tooSmallRows,
} from './cabinet'
import type { Cabinet, DeckKey, MenuGame, Row } from './cabinet'
import { doomCells, doomEnded, doomPhase, doomStatus, hideDoom, pressDoom, showDoom, startDoom } from './games/doom/play'
import { DOOM_KEYS, TYPED_KEYS, caughtKeys, doomKey, isCatcherMessage } from './games/doom/keys'
import { doomBottom, doomCabinet, doomTop, layoutFor } from './games/doom/screen'
import { GAMES } from './games/index'
import type { GameManifest } from './games/index'
import type { BoardProps, SnakeMessage } from './games/snake/board'
import { claimed, posted } from './games/snake/keep'
import type { Keep } from './games/snake/keep'
import { BOARD_KEYS, heard } from './games/snake/keys'
import { points } from './games/snake/rules'
import type { SnakeGame } from './games/snake/rules'
import { mapRows, playRows } from './games/stack-dive/cells'
import { isRun, newRun, toggleMap, turn } from './games/stack-dive/rules'
import type { Action, Run } from './games/stack-dive/rules'
import {
  BUTTON_ACTION,
  BUTTON_HOTKEY,
  DIVE_BUTTONS,
  DIVE_KEYS,
  diveBottom,
  diveKeys,
  diveTop,
  endScreen,
  isDiveButton,
} from './games/stack-dive/screen'
import { mapSvg, playSvg } from './games/stack-dive/svg'
import { drawRow } from './rows'
import { VERSION } from './version'

const PANE = 'side-quest'
const TITLE = 'Side Quest'
const MENU: Screen = ''
const SNAKE: Screen = 'snake'
const DIVE: Screen = 'stack-dive'
const DOOM: Screen = 'doom'
/** The key of Freedoom's view, the `Raster` its frames are painted into. */
const DOOM_VIEW = 'doom:view'
/** The key of the Button that starts Freedoom again once it stopped. */
const DOOM_NEW = 'doom:new'
/** The Z key of Freedoom's deck beside the chat, a Button: its hotkey takes the whole window. */
const DOOM_SEAT = 'doom:seat'
/** The `Client` that takes Freedoom's keys in the whole window (games/doom/catcher.tsx). */
const DOOM_CATCHER = 'doom:keys'
/** The key of the Snake board's `Client`. */
const SNAKE_BOARD = 'snake:board'
/** The key of the MENU Button, which goes back to the menu. */
const BACK = 'back'
/** Where a bug report goes, with the issue form that asks for the report. */
const NEW_BUG_URL =
  'https://github.com/loiaconof/claude-code-side-quest/issues/new?template=bug_report.yml'

/** The pane as last drawn, for `/side-quest report`. Starts over at a reload. */
type PaneSeen = { surface: string; placement: string; columns: number; rows: number }
let lastPane: PaneSeen | undefined
/**
 * The screen as last drawn, for the `ui.key` hook: read here, it costs the
 * hook no `$` call. Starts over at a reload, until the next drawing.
 */
let drawnScreen: Screen | undefined
/** Whether the last drawing showed Stack Dive's screen itself, not the too-small one: only then do its keys play. */
let isDiveShown = false
/** Whether the last drawing showed Freedoom's view or its stopped screen: only then do its keys play. */
let isDoomShown = false
/** Whether the terminal drew the pane last in the whole window. */
let isFullSeat = false
/** Whether Freedoom was last asked for in the whole window: picked from the menu, or Z. */
let wantsFull = false
/** The newest key of the catcher's played: its posts repeat the last few. */
let caughtSeq = 0
/** Whether the pane held the keys when last drawn on the terminal: a burst of keys at the prompt is then the pane's (burst.ts). */
let paneKeys: PaneKeys = NO_KEYS
/** The last key `ui.key` took: an edit of it a moment later is that key, late, played already (burst.ts). */
let lastHeard: Heard | undefined
/**
 * The Snake game kept for each surface (`terminal`, `desktop`), handed to a
 * board drawn anew: when the pane moves (beside the chat, under it,
 * minimized) or closes and opens again, its `Client` starts with empty state.
 * One game a surface, as a session drawn on both plays one game on each. The
 * rules are in keep.ts. Not an atom: it changes every step, and nothing is
 * drawn from it but the handover. Emptied for the menu, as a game left is
 * over; starts over at a reload.
 */
const keeps = new Map<string, Keep>()
/**
 * The too-small screen's blink while the pane draws it: the title's phase,
 * the timer that turns it, and whether a drawing showed it since the last turn.
 */
let isLit = true
let blinkTimer: Timer | undefined
let isBlinkSeen = false

const stopBlink = () => {
  blinkTimer?.cancel()
  blinkTimer = undefined
  isLit = true
}

// Which screen the pane shows. Bump the `shape` tag whenever the meaning of
// the value changes: a value stored by an earlier version is then ignored
// after a reload.
const screen = atom({ plugin: 'side-quest', key: 'screen' } as const, MENU, {
  shape: 'screen-1',
})

const snakeBest = atom({ plugin: 'side-quest', key: 'snakeBest' } as const, 0 as SnakeBest, {
  shape: 'snake-best-1',
})

const snakeKeys = atom({ plugin: 'side-quest', key: 'snakeKeys' } as const, [] as SnakeKeys, {
  shape: 'snake-keys-1',
})

// The Stack Dive run of this session and its best score. A run is turn-based,
// so the pane draws it from this atom alone: every key is one turn, worked out
// by the pure rules (games/stack-dive/rules.ts) inside `update`, so keys
// pressed fast are played in order.
const diveRun = atom({ plugin: 'side-quest', key: 'diveRun' } as const, null as DiveRun, {
  shape: 'dive-run-2',
})

const diveBest = atom({ plugin: 'side-quest', key: 'diveBest' } as const, 0 as DiveBest, {
  shape: 'dive-best-1',
})

/** Starts Freedoom; the pane is drawn again as it loads, and once it is ready or failed. */
const launchDoom = ($: EngineInterface) => startDoom($).catch(() => undefined)

/**
 * Opens the pane, asking for the keys: it takes them only while the prompt
 * box is empty. The dark ground is the cabinet's screen; every text in the
 * pane sets a color of its own for it (see hooks/arcade.ts).
 */
const openPane = ($: EngineInterface) =>
  $.ui.open({
    id: PANE,
    title: TITLE,
    focus: true,
    backgroundColor: ARCADE.screen,
    // Each open seats the pane anew: one that takes the keys back asks for the whole window again.
    ...(wantsFull ? { placement: 'full' as const } : {}),
  })

/**
 * Seats the pane in the whole window, or back beside the chat. Only the
 * person's own ask earns the whole window: the menu's pick, or Z, the bottom
 * border's hotkey. Escape, a dialog, or a key that leaves for the prompt in a
 * docked pane seats it back beside the chat.
 */
function seatPane($: EngineInterface, isFull: boolean) {
  wantsFull = isFull

  return openPane($)
}

/**
 * Seats Freedoom in the whole window and hands the catcher the keys: the ring
 * may still be on the Button pressed, which the whole window draws no more,
 * and a key on a ring with nothing to take it would leave the window.
 */
function seatWhole($: EngineInterface) {
  return seatPane($, true).then(() => {
    void $.ui.focus({ requestId: PANE, key: DOOM_CATCHER }).catch(() => undefined)
  })
}

/** Whether the screen last drawn plays `key`, as `ui.key` names it: the keys `takeKey` takes. */
function playsKey(key: string): boolean {
  if (key === 'm') return drawnScreen !== undefined && drawnScreen !== MENU
  // Z is the deck's hotkey: a Button's press is the person's own ask, which the whole window needs.
  if (drawnScreen === DOOM) return key !== 'z'
  if (drawnScreen === DIVE) return isDiveShown && DIVE_KEYS[key] !== undefined

  return drawnScreen === SNAKE && BOARD_KEYS.includes(key)
}

/**
 * A key the pane plays on the screen it shows, as `ui.key` names it: true
 * when it is taken, false to let it go on. Read from the last drawing, it
 * costs no `$` call, and the work it starts is not awaited: a hook that
 * waited past 50 ms would let the key go on too, and a board holding the
 * focus would then play it twice.
 */
function takeKey($: EngineInterface, key: string): boolean {
  if (!playsKey(key)) return false
  if (key === 'm') {
    keeps.clear()
    void update($, screen, () => MENU).catch(() => undefined)
    // The menu sits beside the chat.
    if (wantsFull) void seatPane($, false).catch(() => undefined)

    return true
  }
  if (drawnScreen === DOOM) {
    const doom = doomKey(key)
    if (doom === 'm') {
      void update($, screen, () => MENU).catch(() => undefined)
      if (wantsFull) void seatPane($, false).catch(() => undefined)
      return true
    }
    // A capital Z: the whole window asked by ui.key is no press of the person's, and earns nothing.
    if (doom === 'z') return true
    if (isDoomShown) {
      // N starts Freedoom again once it stopped; while it plays, N is Doom's "no".
      if (doom === 'n' && doomPhase() === 'ended') void launchDoom($)
      else pressDoom(doom)
    }

    return true
  }
  const what = DIVE_KEYS[key]
  if (drawnScreen === DIVE && what) {
    void playDive($, what).catch(() => undefined)

    return true
  }
  void update($, snakeKeys, keys => heard(keys, key)).catch(() => undefined)

  return true
}

/** A seed for a new run. */
const freshSeed = () => Math.floor(Math.random() * 0x100000000)

/** One Stack Dive key: a turn, the map, or a new run; the best score kept. */
async function playDive($: EngineInterface, what: Action | 'map' | 'new') {
  const run: Run | null = await update($, diveRun, current => {
    // N starts a new run once this one is over, never in the middle of one.
    if (what === 'new') return isRun(current) && current.status === 'playing' ? current : newRun(freshSeed())
    if (!isRun(current)) return newRun(freshSeed())
    if (what === 'map') return toggleMap(current)
    return turn(current, what)
  })
  if (run && run.score > 0) await update($, diveBest, best => Math.max(best, run.score))
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'side-quest',
      description: 'Open the games pane beside the chat (report: details for a bug report)',
      argumentHint: '[report]',
      // Runs at once, even while Claude is working.
      immediate: true,
    })

    return next(e)
  })

  on('command.run', { command: 'side-quest' }, async ($, e) => {
    if (e.args.trim().toLowerCase() === 'report') {
      return { text: await report($), isTextDisplayOnly: true }
    }

    const opened = await openPane($)
    // The pane takes the keys only when the prompt is empty: Ctrl+X Tab
    // moves them either way.
    const text = opened.isPlaced
      ? 'Side Quest is open. Ctrl+X then Tab moves the keys between the chat and the pane.'
      : 'Side Quest is open but not shown yet: widen the terminal.'

    return { text, isTextDisplayOnly: true }
  })

  // What the Snake board posts: back to the menu, its claim on the game kept,
  // or its game, to keep (keep.ts). Each carries the best score it finished.
  // In the whole window the catcher is the only stop of Freedoom's ring: a
  // move off it is Tab, which the catcher never hears. It stays, and Tab opens the map.
  on('ui.focus', { requestId: PANE }, ($, e, next) => {
    if (!isFullSeat || drawnScreen !== DOOM || e.origin.kind !== 'person' || e.element === DOOM_CATCHER) return next(e)
    takeKey($, 'tab')

    return {}
  })

  // Freedoom's keys in the whole window, from its catcher: each played as ui.key would have.
  on('ui.message', { requestId: PANE, element: DOOM_CATCHER }, ($, e) => {
    if (isCatcherMessage(e.data)) {
      const { keys, last } = caughtKeys(e.data.recent, caughtSeq)
      caughtSeq = last
      for (const key of keys) {
        // Z, in the whole window: back beside the chat. Beside it, Z is the deck's hotkey.
        if (doomKey(key) === 'z') void seatPane($, false).catch(() => undefined)
        else takeKey($, key)
      }
    }

    return {}
  })

  on('ui.message', async ($, e, next) => {
    if (e.requestId !== PANE || e.element !== SNAKE_BOARD) return next(e)

    const message = e.data as Partial<SnakeMessage> | null
    // The keep changes before any await, so posts count in the order they came.
    if (message?.type === 'menu') {
      keeps.clear()
    } else if (message?.type === 'claim' && typeof message.by === 'string') {
      // Drawn anew, the pane's props hand the board the game kept; drawn on
      // another screen, it empties the keep again.
      keeps.set(e.surface, claimed(keeps.get(e.surface) ?? {}, message.by))
      $.ui.invalidate('ui.render')
    } else if (message?.type === 'game' && typeof message.by === 'string' && isGame(message.game)) {
      // Only while Snake is drawn: a board on its way out can post after the menu is.
      const keep = keeps.get(e.surface)
      if (keep && drawnScreen === SNAKE) keeps.set(e.surface, posted(keep, message.by, message.game))
    }
    const best = message?.best
    if (typeof best === 'number' && Number.isFinite(best) && best > (await read($, snakeBest))) {
      await update($, snakeBest, known => Math.max(known, best))
    }
    if (message?.type === 'menu') await update($, screen, () => MENU)

    return {}
  })

  // On the terminal a `Client` in a docked pane hears keys only after a click
  // on it, while the pane hears them as soon as it holds the keyboard (opened
  // focused, or Ctrl+X Tab). Pass Snake's keys on to the board in its props,
  // so it plays from the keyboard alone. On the Snake screen Enter and Space
  // are the game's, as on the board itself.
  //
  // M goes back to the menu from any other screen. The MENU key is drawn
  // "(M) MENU", which a Button's hotkey would spell "m: (M) MENU", so on the
  // terminal M comes through here; elsewhere the Button keeps the hotkey.
  //
  // Only the keys named wait for this hook, and `takeKey` answers at once.
  //
  // Stack Dive is drawn here, not by a Client: on the terminal its keys come
  // through here too, each one turn (DIVE_KEYS); elsewhere its Buttons keep
  // hotkeys.
  //
  // Freedoom plays on the terminal alone, and all its keys come through here
  // (DOOM_KEYS): each press holds a Doom key down for a while (games/doom/keys.ts).
  // On its screen every typed key stays (TYPED_KEYS): text the pane let go
  // would take the keys to the prompt, in the middle of a fight.
  on(
    'ui.key',
    {
      component: 'Pane',
      requestId: PANE,
      key: [...new Set([...BOARD_KEYS, ...Object.keys(DIVE_KEYS), ...Object.keys(DOOM_KEYS), ...TYPED_KEYS, 'm'])],
    },
    ($, e, next) => {
      if (e.ctrl || e.meta || !takeKey($, e.key)) return next(e)
      lastHeard = { key: keyName(e.key), at: performance.now() }

      return {}
    },
  )

  // Keys that leave a game for the prompt box (burst.ts). Keys read at once
  // skip `ui.key`: letters come here as one edit naming no key, a burst; a
  // letter read with an arrow as an edit of its own. Both are played as if
  // heard above. A key whose `ui.key` hook answered after 50 ms (the engine
  // busy, a level loading) was played there, and goes on all the same: it
  // comes here a moment after, and is not played twice.
  // While a game's screen held the keys a moment ago, and the pane is still
  // up and shown, the edit is the pane's: the prompt box stays as it was, and
  // the pane asks for the keys back. A pane closed, or behind another's tab,
  // was not drawn without the keys: the engine's record says so, asked only
  // then. Only edits of 1 to 12 characters (BURST_MOST) wait for this hook: a
  // longer one is a paste, and the prompt's.
  on('prompt.edit', { inputText: /^[\s\S]{1,12}$/ }, async ($, e, next) => {
    const isGame = drawnScreen !== undefined && drawnScreen !== MENU
    const now = performance.now()
    if (!isGame || !isPanesBurst(paneKeys, now)) return next(e)
    const pane = (await $.ui.panes()).find(one => one.id === PANE)
    if (!pane?.isShown || !pane.isPlaced) {
      paneKeys = NO_KEYS
      return next(e)
    }
    if (e.key === undefined) {
      if (!isBurst(e.inputText)) return next(e)
      for (const key of burstKeys(e.inputText)) takeKey($, key)
    } else {
      const key = editKey(e.key.key)
      if (e.key.ctrl || e.key.meta || !playsKey(key)) return next(e)
      // One heard key comes back once at most.
      const heard = lastHeard
      lastHeard = undefined
      if (!isEcho(heard, keyName(e.key.key), now)) takeKey($, key)
    }
    void openPane($).catch(() => undefined)

    return { text: e.text, cursor: e.cursor }
  })

  // The pane is an arcade cabinet (see ./cabinet.ts): the marquee above, the
  // screen, and the deck, coin door and base below. The menu's screen is drawn
  // here; Snake's board draws its own, borders included.
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    if (e.surface === 'terminal') paneKeys = drawnWith(paneKeys, e.props.isFocused, performance.now())
    if (e.surface === 'terminal') isFullSeat = e.props.placement === 'full'
    const elements = $.ui.resolve(e)
    const { Box, Text, Button } = elements
    const current = await read($, screen)
    const best = await read($, snakeBest)
    // Only now, with nothing more to wait for: a key heard during a wait
    // above still meets the screen drawn last, not one half drawn.
    drawnScreen = current
    isDiveShown = false
    isDoomShown = false
    if (current !== SNAKE) keeps.clear()
    const handover = keeps.get(e.surface)?.handover
    const game = GAMES.find(one => one.id === current)
    const columns = e.props.bodyColumns
    const rows = e.props.scroll.bodyRows
    lastPane = { surface: e.surface, placement: e.props.placement, columns, rows }
    const cabinet = cabinetFor(columns, rows)
    // The terminal and desktop count the pane in character cells, and only
    // they draw a `Client`: the other surfaces list it among their elements
    // but leave it empty. Elsewhere the size may mean something else, so the
    // cabinet is drawn whatever it says.
    const isCellular = e.surface === 'terminal' || e.surface === 'desktop'
    const canDrawBoard = isCellular && 'Client' in elements
    // A minimized pane on the desktop (`widget`) is small on purpose: no
    // advice to make it bigger there.
    const isCramped = isCellular && e.props.placement !== 'widget' && isTooSmall(columns, rows)

    // Back to the menu: the game left is over, so no board takes it up again.
    const toMenu = () => {
      keeps.clear()
      // The menu sits beside the chat.
      if (wantsFull) void seatPane($, false).catch(() => undefined)
      return update($, screen, () => MENU)
    }
    const pick = async (id: string) => {
      // A run waits where it was left; the first is made here.
      if (id === DIVE) await update($, diveRun, current => (isRun(current) ? current : newRun(freshSeed())))
      await update($, screen, () => id)
      // Freedoom takes the whole window: every cell of it is pixels.
      if (id === DOOM && e.surface === 'terminal') await seatWhole($).catch(() => undefined)
      // Hand the keys to the board, so the arrows steer at once. Best effort:
      // where the pane does not hold the keys, a click on the board does it.
      if (id === SNAKE) {
        await $.ui.focus({ requestId: PANE, key: SNAKE_BOARD }).catch(() => undefined)
      }
    }

    // A Button of the cabinet, drawn from its runs. On the terminal the pane
    // hears the game's keys itself, so only the menu's digits are hotkeys there.
    const button = (key: string, runs: Row) => {
      const offTerminal = e.surface !== 'terminal'
      const hotkey =
        runs.find(one => one.hotkey)?.hotkey ??
        (!offTerminal ? undefined : key === BACK ? 'm' : isDiveButton(key) ? BUTTON_HOTKEY[key] : undefined)
      const onPress = () =>
        key === BACK
          ? toMenu()
          : key === DOOM_SEAT
            ? seatWhole($).catch(() => undefined)
            : key === DOOM_NEW
            ? launchDoom($)
            : isDiveButton(key)
            ? playDive($, BUTTON_ACTION[key])
            : pick(key.replace(/^game:/, ''))

      return (
        <Button key={key} plain hotkey={hotkey} onPress={onPress}>
          {runs
            .filter(one => !one.hotkey)
            .map(one => (
              <Text color={one.color} bold={one.bold ?? false}>
                {one.text}
              </Text>
            ))}
        </Button>
      )
    }

    // A row of the cabinet, the runs of each Button drawn as that Button.
    const draw = (row: Row) => {
      if (!row.some(one => one.button)) return drawRow(Text, row)

      const parts: RenderElement[] = []
      for (let start = 0; start < row.length; ) {
        const key = row[start]!.button
        let end = start
        while (end < row.length && row[end]!.button === key) end++
        const runs = row.slice(start, end)
        parts.push(key ? button(key, runs) : drawRow(Text, runs))
        start = end
      }

      return <Box flexDirection="row">{parts}</Box>
    }

    // The cabinet stops growing at its largest size: in a bigger pane it sits
    // in the middle, the room it leaves split on both sides. Across on every
    // surface; down where the pane counts its height in rows of cells.
    const centered = (content: RenderElement) => (
      <Box
        flexDirection="column"
        alignItems="center"
        justifyContent="center"
        mono
        backgroundColor={ARCADE.screen}
        {...(isCellular ? { minHeight: rows } : {})}
      >
        {content}
      </Box>
    )

    const cabinetAround = (
      screenRows: Row[] | undefined,
      board: RenderElement | undefined,
      keys: DeckKey[],
      hints: Row[],
    ) =>
      centered(
        <Box flexDirection="column">
          {marqueeRows(cabinet).map(draw)}
          {screenRows ? screenRows.map(draw) : board}
          {deckRows(cabinet, keys, hints, VERSION).map(draw)}
        </Box>,
      )

    // Too small for the cabinet: say so instead. A Snake board stays drawn and
    // says it itself, so the game it holds is kept, paused.
    if (isCramped && !(game?.id === SNAKE && canDrawBoard)) {
      // Blink the title as the board's prompts blink. The timer stops at the
      // next drawing of anything else, or a turn with no drawing at all.
      isBlinkSeen = true
      blinkTimer ??= $.clock.every(BLINK_MS, () => {
        if (!isBlinkSeen) return stopBlink()
        isBlinkSeen = false
        isLit = !isLit
        $.ui.invalidate('ui.render')
      })

      hideDoom()
      return centered(<Box flexDirection="column">{tooSmallRows(columns, rows, VERSION, isLit).map(draw)}</Box>)
    }
    stopBlink()
    if (current !== DOOM) hideDoom()

    if (game?.id === DOOM) {
      // Freedoom paints its frames into a Raster, which only the terminal draws.
      if (e.surface !== 'terminal' || !('Raster' in elements)) {
        hideDoom()
        const words: Row[] = [[seg('FREEDOOM PLAYS', ARCADE.text)], [seg('IN THE TERMINAL', ARCADE.text)]]
        const screenRows = [
          screenTop(cabinet, game.title),
          ...messageScreen(cabinet, words),
          screenBottom(cabinet, ...(cabinet.tier === 'S' ? [hint('ESC CHAT')] : [])),
        ]
        return cabinetAround(screenRows, undefined, PLACEHOLDER_KEYS, gameHints(cabinet))
      }

      const { Raster } = elements
      // In the whole window the pane hears no key: the catcher takes them, focused from the start,
      // drawn as one dark row under the cabinet.
      const catcher =
        isFullSeat && 'Client' in elements ? (
          <elements.Client key={DOOM_CATCHER} module="./games/doom/catcher.tsx" props={null} autoFocus />
        ) : null
      // Beside the chat, the cabinet of the other games; in the whole window, borders only around every cell.
      const isWhole = isFullSeat
      const doomCab = isWhole ? doomCabinet(columns, catcher ? rows - 1 : rows) : cabinet
      const layout = layoutFor(doomCab)
      const phase = doomPhase()
      const isPaused = !e.props.isFocused
      isDoomShown = true
      if (phase === 'off') void launchDoom($)
      const top = draw(doomTop(doomCab, phase === 'ready' ? doomStatus() : undefined, phase === 'ready' && isPaused))
      const bottom = draw(doomBottom(doomCab, isWhole))
      const framed = (body: RenderElement | Row[], keys: DeckKey[]) => {
        const screenBody = Array.isArray(body) ? body.map(draw) : body
        if (!isWhole) {
          const board = (
            <Box flexDirection="column">
              {top}
              {screenBody}
              {bottom}
            </Box>
          )
          return cabinetAround(undefined, board, keys, doomHints(doomCab))
        }

        return centered(
          <Box flexDirection="column">
            {top}
            {screenBody}
            {bottom}
            {deckRows(doomCab, keys, [], VERSION).map(draw)}
            {catcher}
          </Box>,
        )
      }

      if (phase !== 'ready' || !layout) {
        hideDoom()
        const ended = doomEnded()
        const words: Row[] =
          phase === 'ended'
            ? [
                [seg(ended?.isQuit ? 'GAME OVER' : 'FREEDOOM STOPPED', ARCADE.danger, true)],
                ...(ended && !ended.isQuit && ended.reason
                  ? [[seg(ended.reason.slice(0, Math.max(0, doomCab.inner - 4)), ARCADE.dim)]]
                  : []),
                [],
                [seg('(N) NEW GAME', ARCADE.ink, true)],
              ]
            : [[seg('LOADING FREEDOOM', ARCADE.title, true)]]
        const keys: DeckKey[] =
          phase === 'ended'
            ? [{ key: '(N)', label: 'NEW', kind: 'live', button: DOOM_NEW }, MENU_KEY, ESC_KEY]
            : PLACEHOLDER_KEYS
        return framed(messageScreen(doomCab, words), keys)
      }

      const { view, left, right, above, below } = layout
      showDoom($, { requestId: PANE, key: DOOM_VIEW }, view, !isPaused)
      const blank = (columns: number) => <Text color={ARCADE.screen}>{' '.repeat(columns)}</Text>
      const wall = (
        <Box flexDirection="column">
          {Array.from({ length: doomCab.screenRows }, () => (
            <Text color={ARCADE.line}>│</Text>
          ))}
        </Box>
      )
      const body = (
        <Box flexDirection="row">
          {wall}
          <Box flexDirection="column" width={doomCab.inner} height={doomCab.screenRows}>
            {Array.from({ length: above }, () => blank(doomCab.inner))}
            <Box flexDirection="row">
              {left > 0 ? blank(left) : null}
              <Raster key={DOOM_VIEW} columns={view.columns} rows={view.rows} cells={doomCells(view)} />
              {right > 0 ? blank(right) : null}
            </Box>
            {Array.from({ length: below }, () => blank(doomCab.inner))}
          </Box>
          {wall}
        </Box>
      )

      return framed(body, isWhole ? PLACEHOLDER_KEYS : DOOM_DECK)
    }

    if (game?.id === DIVE) {
      isDiveShown = true
      const run = await read($, diveRun)
      const diveHigh = await read($, diveBest)
      // Only the terminal hears the arrow keys; elsewhere WASD are the arrow Buttons' hotkeys.
      const hints = gameHints(cabinet, e.surface === 'terminal' ? 'ARROWS MOVE' : 'WASD MOVE')
      if (!isRun(run)) {
        const words: Row[] = [[seg('(N) NEW RUN', ARCADE.ink, true)]]
        const keys: DeckKey[] = [{ key: '(N)', label: 'NEW', kind: 'live', button: DIVE_BUTTONS.new }, MENU_KEY, ESC_KEY]
        return cabinetAround(
          [screenTop(cabinet, game.title), ...messageScreen(cabinet, words), screenBottom(cabinet)],
          undefined,
          keys,
          hints,
        )
      }

      const top = diveTop(cabinet, run, diveHigh)
      const bottom = diveBottom(cabinet, run)
      const keys = diveKeys(run, [MENU_KEY, ESC_KEY])
      if (run.status !== 'playing') return cabinetAround([top, ...endScreen(cabinet, run), bottom], undefined, keys, hints)

      // Where Svg is drawn, our line drawings; the terminal draws pixels of half blocks.
      if ('Svg' in elements && e.surface !== 'terminal') {
        const { Svg } = elements
        const source = run.mapOpen
          ? mapSvg(run, cabinet.inner, cabinet.screenRows)
          : playSvg(run, cabinet.inner, cabinet.screenRows)
        const wall = (
          <Box flexDirection="column">
            {Array.from({ length: cabinet.screenRows }, () => (
              <Text color={ARCADE.line}>│</Text>
            ))}
          </Box>
        )
        const board = (
          <Box flexDirection="column">
            {draw(top)}
            <Box flexDirection="row">
              {wall}
              <Box width={cabinet.inner} height={cabinet.screenRows}>
                <Svg source={source} alt={run.mapOpen ? 'The map of the depth' : 'The rooms around the hero'} />
              </Box>
              {wall}
            </Box>
            {draw(bottom)}
          </Box>
        )
        return cabinetAround(undefined, board, keys, hints)
      }

      const body = run.mapOpen ? mapRows(run, cabinet) : playRows(run, cabinet)
      return cabinetAround([top, ...body, bottom], undefined, keys, hints)
    }

    if (!game) {
      const diveHigh = await read($, diveBest)
      const lastHotkey = Math.min(GAMES.length, 9)
      const play = `1-${lastHotkey} PLAY`
      const isS = cabinet.tier === 'S'
      const screenRows = [
        screenTop(cabinet, isS ? 'Side Quest' : 'Select game', VERSION),
        ...menuScreen(cabinet, GAMES.map((one, index) => menuGame(one, index, { [SNAKE]: points(best), [DIVE]: diveHigh }))),
        isS
          ? screenBottom(cabinet, hint('ARROWS', play, 'ESC CHAT'), hint(play, 'ESC CHAT'), hint('ESC CHAT'))
          : screenBottom(cabinet),
      ]

      return cabinetAround(screenRows, undefined, menuKeys(), menuHints(cabinet, play))
    }

    if (game.id === SNAKE && canDrawBoard && 'Client' in elements) {
      const { Client } = elements
      const props: BoardProps = {
        best,
        isPaneFocused: e.props.isFocused,
        columns,
        rows,
        isCramped,
        keys: await read($, snakeKeys),
        ...(handover ? { handover } : {}),
      }
      const board = <Client key={SNAKE_BOARD} module="./games/snake/board.tsx" props={props} />
      if (isCramped) return centered(board)

      return cabinetAround(undefined, board, SNAKE_KEYS, gameHints(cabinet, 'ARROWS MOVE'))
    }

    // A game not written yet, or Snake where no board can be drawn.
    const words: Row[] =
      game.id === SNAKE
        ? [[seg('SNAKE PLAYS IN THE TERMINAL', ARCADE.text)], [seg('AND IN THE DESKTOP APP', ARCADE.text)]]
        : [[seg('COMING SOON', ARCADE.title, true)]]
    const screenRows = [
      screenTop(cabinet, game.title),
      ...messageScreen(cabinet, words),
      screenBottom(cabinet, ...(cabinet.tier === 'S' ? [hint('ESC CHAT')] : [])),
    ]

    return cabinetAround(screenRows, undefined, PLACEHOLDER_KEYS, gameHints(cabinet))
  })
}

/** Whether a posted game has the shape of one: it crosses from the drawing thread. */
function isGame(value: unknown): value is SnakeGame {
  const game = value as Partial<SnakeGame> | null
  return (
    typeof game === 'object' &&
    game !== null &&
    Array.isArray(game.body) &&
    game.body.length > 0 &&
    typeof game.width === 'number' &&
    typeof game.height === 'number' &&
    typeof game.score === 'number' &&
    typeof game.status === 'string'
  )
}

/** A game as the menu lists it: its high score where it keeps one, SOON where it is not written yet. */
function menuGame(game: GameManifest, index: number, bests: Readonly<Record<string, number>>): MenuGame {
  const best = bests[game.id]
  const tag = !game.isReady ? 'SOON' : best !== undefined ? `HI ${scoreText(best)}` : 'PLAY'

  return {
    id: game.id,
    title: game.title,
    blurb: game.blurb,
    isReady: game.isReady,
    tag,
    ...(index < 9 ? { hotkey: String(index + 1) } : {}),
  }
}

/** The menu's deck: the joystick, a key for each game, Esc. */
function menuKeys(): DeckKey[] {
  return [
    { key: '( )', label: 'MOVE', kind: 'stick' },
    ...GAMES.slice(0, 9).map(
      (one, index): DeckKey => ({
        key: `(${index + 1})`,
        label: one.isReady ? 'PLAY' : 'SOON',
        kind: one.isReady ? 'live' : 'off',
      }),
    ),
    { key: '[ESC]', label: 'CHAT', kind: 'esc' },
  ]
}

const MENU_KEY: DeckKey = { key: '(M)', label: 'MENU', kind: 'live', button: BACK }
const ESC_KEY: DeckKey = { key: '[ESC]', label: 'CHAT', kind: 'esc' }

/** Freedoom's deck beside the chat: the joystick, Z for the whole window, Doom's menu, the MENU Button, Esc. */
const DOOM_DECK: DeckKey[] = [
  { key: '( )', label: 'MOVE', kind: 'stick' },
  // Its hotkey asks for the whole window as a press does: one heard by ui.key would not earn it.
  { key: '(Z)', label: 'FULL', kind: 'live', button: DOOM_SEAT, hotkey: 'z' },
  { key: '(Q)', label: 'DOOM', kind: 'live' },
  MENU_KEY,
  ESC_KEY,
]

/** Snake's deck: the joystick, pause, a new game, the MENU Button, Esc. */
const SNAKE_KEYS: DeckKey[] = [
  { key: '( )', label: 'MOVE', kind: 'stick' },
  { key: '(P)', label: 'PAUSE', kind: 'live' },
  { key: '(N)', label: 'NEW', kind: 'live' },
  MENU_KEY,
  ESC_KEY,
]

/** The deck of a screen with nothing to play: the MENU Button, Esc. */
const PLACEHOLDER_KEYS: DeckKey[] = [MENU_KEY, ESC_KEY]

/** The menu's base: what the keys do, longest first. Tier M adds the version itself. */
function menuHints(cabinet: Cabinet, play: string): Row[] {
  if (cabinet.tier === 'M') return [hint('ESC CHAT')]

  return [hint('ARROWS', play, 'ESC CHAT'), hint(play, 'ESC CHAT'), hint('ESC CHAT')]
}

/** Freedoom's base beside the chat: the keys the deck leaves out, longest first. */
function doomHints(cabinet: Cabinet): Row[] {
  if (cabinet.tier === 'M') return [hint('ESC CHAT')]

  return [hint('ARROWS MOVE', 'SPACE FIRE', 'ESC CHAT'), hint('SPACE FIRE', 'ESC CHAT'), hint('ESC CHAT')]
}

/** A game's base: what the keys do, longest first. */
function gameHints(cabinet: Cabinet, move?: string): Row[] {
  if (cabinet.tier === 'M') return [hint('ESC CHAT')]

  return [...(move ? [hint(move, 'ESC CHAT')] : []), hint('ESC CHAT')]
}

/**
 * The lines `/side-quest report` prints, to paste into a bug report: the
 * versions, the system and the pane as last drawn. No paths, names or keys.
 */
async function report($: EngineInterface) {
  const claude = await $.session.version()
  // `machine` can reject in a hosted session: the report goes on without it.
  const machine = await $.session.machine().catch(() => undefined)
  const screenNow = (await read($, screen)) || 'menu'
  const pane = lastPane
    ? `${lastPane.surface}, ${lastPane.placement}, ${lastPane.columns}x${lastPane.rows} (columns x rows)`
    : 'not drawn yet'

  return [
    'Side Quest report: paste it into the bug report.',
    '',
    `Side Quest: ${VERSION}`,
    `Claude Code: ${claude.version}`,
    `System: ${machine ? `${machine.sysname} ${machine.release} ${machine.machine}` : 'unknown'}`,
    `Pane: ${pane}`,
    `Screen: ${screenNow}`,
    '',
    `New bug report: ${NEW_BUG_URL}`,
  ].join('\n')
}
