import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderElement, Timer } from 'claude-code'

import type { DiveBest, DiveRun, Screen, SnakeBest, SnakeKeys } from '../types'
import { ARCADE, BLINK_MS, scoreText } from './arcade'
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

    // The dark ground is the cabinet's screen; every text in the pane sets a
    // color of its own for it (see hooks/arcade.ts).
    const opened = await $.ui.open({
      id: PANE,
      title: TITLE,
      focus: true,
      backgroundColor: ARCADE.screen,
    })
    // The pane takes the keys only when the prompt is empty: Ctrl+X Tab
    // moves them either way.
    const text = opened.isPlaced
      ? 'Side Quest is open. Ctrl+X then Tab moves the keys between the chat and the pane.'
      : 'Side Quest is open but not shown yet: widen the terminal.'

    return { text, isTextDisplayOnly: true }
  })

  // What the Snake board posts: back to the menu, its claim on the game kept,
  // or its game, to keep (keep.ts). Each carries the best score it finished.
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
  // Only the keys named wait for this hook. The key is taken at once and
  // stored after: a hook that waited past 50 ms would let the key go on too,
  // and a board holding the focus would then play it twice.
  //
  // Stack Dive is drawn here, not by a Client: on the terminal its keys come
  // through here too, each one turn (DIVE_KEYS); elsewhere its Buttons keep
  // hotkeys.
  on(
    'ui.key',
    { component: 'Pane', requestId: PANE, key: [...new Set([...BOARD_KEYS, ...Object.keys(DIVE_KEYS), 'm'])] },
    ($, e, next) => {
      if (e.ctrl || e.meta) return next(e)

      if (e.key === 'm') {
        if (drawnScreen === undefined || drawnScreen === MENU) return next(e)
        keeps.clear()
        void update($, screen, () => MENU).catch(() => undefined)

        return {}
      }
      if (drawnScreen === DIVE) {
        const what = DIVE_KEYS[e.key]
        if (!what || !isDiveShown) return next(e)
        void playDive($, what).catch(() => undefined)

        return {}
      }
      if (drawnScreen !== SNAKE || !BOARD_KEYS.includes(e.key)) return next(e)
      void update($, snakeKeys, keys => heard(keys, e.key)).catch(() => undefined)

      return {}
    },
  )

  // The pane is an arcade cabinet (see ./cabinet.ts): the marquee above, the
  // screen, and the deck, coin door and base below. The menu's screen is drawn
  // here; Snake's board draws its own, borders included.
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const elements = $.ui.resolve(e)
    const { Box, Text, Button } = elements
    const current = await read($, screen)
    drawnScreen = current
    isDiveShown = false
    if (current !== SNAKE) keeps.clear()
    const handover = keeps.get(e.surface)?.handover
    const best = await read($, snakeBest)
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
      return update($, screen, () => MENU)
    }
    const pick = async (id: string) => {
      // A run waits where it was left; the first is made here.
      if (id === DIVE) await update($, diveRun, current => (isRun(current) ? current : newRun(freshSeed())))
      await update($, screen, () => id)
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

      return centered(<Box flexDirection="column">{tooSmallRows(columns, rows, VERSION, isLit).map(draw)}</Box>)
    }
    stopBlink()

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
