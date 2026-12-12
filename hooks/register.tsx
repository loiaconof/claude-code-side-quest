import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Screen, SnakeBest, SnakeKeys } from '../types'
import { ARCADE, bezel, center, marquee, scoreText } from './arcade'
import { GAMES } from './games/index'
import type { BoardProps, SnakeMessage } from './games/snake/board'
import { BOARD_KEYS, heard } from './games/snake/keys'
import { points } from './games/snake/rules'
import { VERSION } from './version'

const PANE = 'side-quest'
const TITLE = 'Side Quest'
const MENU: Screen = ''
const SNAKE: Screen = 'snake'
/** The key of the Snake board's `Client`. */
const SNAKE_BOARD = 'snake:board'
/** The widest a marquee or a menu row gets, in columns. */
const MAX_MARQUEE = 38
const MAX_ROW = 32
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

  // What the Snake board posts: back to the menu, or a finished game's score.
  on('ui.message', async ($, e, next) => {
    if (e.requestId !== PANE || e.element !== SNAKE_BOARD) return next(e)

    const message = e.data as SnakeMessage | null
    if (message?.type === 'menu') {
      await update($, screen, () => MENU)
    } else if (message?.type === 'score' && typeof message.score === 'number') {
      await update($, snakeBest, best => Math.max(best, message.score))
    }

    return {}
  })

  // On the terminal a `Client` in a docked pane hears keys only after a click
  // on it, while the pane hears them as soon as it holds the keyboard (opened
  // focused, or Ctrl+X Tab). Pass Snake's keys on to the board in its props,
  // so it plays from the keyboard alone. Only the keys named wait for this
  // hook; M (the MENU button's hotkey) and the rest go on as usual. On the
  // Snake screen Enter and Space are the game's, as on the board itself.
  //
  // The key is taken at once and stored after: a hook that waited past 50 ms
  // would let the key go on too, and a board holding the focus would then
  // play it twice.
  on('ui.key', { component: 'Pane', requestId: PANE, key: [...BOARD_KEYS] }, ($, e, next) => {
    if (e.ctrl || e.meta || drawnScreen !== SNAKE) return next(e)

    void update($, snakeKeys, keys => heard(keys, e.key)).catch(() => undefined)

    return {}
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const elements = $.ui.resolve(e)
    const { Box, Text, Button } = elements
    const current = await read($, screen)
    drawnScreen = current
    const best = await read($, snakeBest)
    const game = GAMES.find(one => one.id === current)
    const columns = e.props.bodyColumns
    lastPane = {
      surface: e.surface,
      placement: e.props.placement,
      columns,
      rows: e.props.scroll.bodyRows,
    }

    // A cabinet's marquee: the title in spaced capitals inside a neon bezel,
    // or one bold line where the pane is too narrow for the bezel.
    const drawMarquee = (title: string, subtitle?: string) => {
      const inner = Math.min(columns - 2, MAX_MARQUEE)
      if (inner < 20) {
        return (
          <Text color={ARCADE.title} bold>
            {title.toUpperCase()}
          </Text>
        )
      }
      const frame = bezel(inner)

      return (
        <Box flexDirection="column" mono>
          <Text color={ARCADE.frame}>{frame.top}</Text>
          <Text>
            <Text color={ARCADE.frame}>{frame.side}</Text>
            <Text color={ARCADE.title} bold>
              {center(marquee(title, inner), inner)}
            </Text>
            <Text color={ARCADE.frame}>{frame.side}</Text>
          </Text>
          {subtitle && (
            <Text>
              <Text color={ARCADE.frame}>{frame.side}</Text>
              <Text color={ARCADE.accent}>{center(subtitle, inner)}</Text>
              <Text color={ARCADE.frame}>{frame.side}</Text>
            </Text>
          )}
          <Text color={ARCADE.frame}>{frame.bottom}</Text>
        </Box>
      )
    }

    const back = (
      <Box>
        <Button key="back" hotkey="m" plain onPress={() => update($, screen, () => MENU)}>
          <Text color={ARCADE.frame} bold>
            MENU
          </Text>
        </Button>
      </Box>
    )

    if (game?.id === SNAKE) {
      // The board is a `Client`, which only the terminal and desktop draw: the
      // other surfaces list it among their elements but leave it empty.
      const canDrawBoard = e.surface === 'terminal' || e.surface === 'desktop'
      if (!canDrawBoard || !('Client' in elements)) {
        return (
          <Box flexDirection="column" gap={1} backgroundColor={ARCADE.screen}>
            {drawMarquee(game.title)}
            <Text color={ARCADE.muted} wrap="wrap">
              SNAKE PLAYS IN THE TERMINAL AND IN THE DESKTOP APP
            </Text>
            {back}
          </Box>
        )
      }

      const { Client } = elements
      const props: BoardProps = {
        best,
        isPaneFocused: e.props.isFocused,
        columns,
        rows: e.props.scroll.bodyRows,
        keys: await read($, snakeKeys),
      }

      return (
        <Box flexDirection="column" gap={1} backgroundColor={ARCADE.screen}>
          <Client key={SNAKE_BOARD} module="./games/snake/board.tsx" props={props} />
          {back}
        </Box>
      )
    }

    if (game) {
      return (
        <Box flexDirection="column" gap={1} backgroundColor={ARCADE.screen}>
          {drawMarquee(game.title)}
          <Text color={ARCADE.title} bold>
            COMING SOON
          </Text>
          {back}
        </Box>
      )
    }

    // A row of the select screen: "SNAKE ........ HI 00120", the hotkey
    // drawn before it by the Button.
    const rowWidth = Math.min(columns - 4, MAX_ROW)
    const lastHotkey = Math.min(GAMES.length, 9)

    return (
      <Box flexDirection="column" gap={1} backgroundColor={ARCADE.screen}>
        {drawMarquee(TITLE, '- ARCADE -')}
        <Box flexDirection="column">
          <Text color={ARCADE.frame} bold>
            SELECT GAME
          </Text>
          {GAMES.map((one, index) => {
            const name = one.title.toUpperCase()
            const tag = !one.isReady
              ? 'SOON'
              : one.id === SNAKE
                ? `HI ${scoreText(points(best))}`
                : 'PLAY'
            const dots = '.'.repeat(Math.max(2, rowWidth - name.length - tag.length - 2))

            return (
              <Box flexDirection="column">
                <Button
                  key={`game:${one.id}`}
                  hotkey={index < 9 ? String(index + 1) : undefined}
                  plain
                  onPress={async () => {
                    await update($, screen, () => one.id)
                    // Hand the keys to the board, so the arrows steer at once.
                    // Best effort: where the pane does not hold the keys, a
                    // click on the board does it.
                    if (one.id === SNAKE) {
                      await $.ui.focus({ requestId: PANE, key: SNAKE_BOARD }).catch(() => undefined)
                    }
                  }}
                >
                  <Text color={one.isReady ? ARCADE.text : ARCADE.muted} bold={one.isReady}>
                    {name}
                  </Text>
                  <Text color={ARCADE.muted}> {dots} </Text>
                  <Text color={one.isReady ? ARCADE.go : ARCADE.muted}>{tag}</Text>
                </Button>
                {one.isReady && (
                  <Text color={ARCADE.muted} wrap="wrap">
                    {'   '}
                    {one.blurb}
                  </Text>
                )}
              </Box>
            )
          })}
        </Box>
        <Text>
          <Text color={ARCADE.title} bold>
            INSERT COIN
          </Text>
          <Text color={ARCADE.muted}> · FREE PLAY</Text>
        </Text>
        <Text color={ARCADE.muted} wrap="wrap">
          ARROWS MOVE · 1-{lastHotkey} PLAY · ESC CHAT
        </Text>
        <Text color={ARCADE.muted}>V{VERSION}</Text>
      </Box>
    )
  })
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
