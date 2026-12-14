import { expect, mock, test } from 'claude-code/testing'

const PANE = {
  plugin: 'side-quest',
  component: 'Pane',
  requestId: 'side-quest',
  props: {
    title: 'Side Quest',
    isFocused: true,
    bodyColumns: 40,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

/** The pane at a height: 20 rows is tier S, 22 M, 28 L, 34 XL. */
const atRows = (bodyRows: number) => ({ ...PANE.props, scroll: { offset: 0, bodyRows } })

const SURFACES = ['terminal', 'desktop'] as const
const TIERS = [20, 22, 28, 34] as const

test('the menu lists the games in the cabinet, at every height', async $ => {
  for (const surface of SURFACES) {
    for (const rows of TIERS) {
      const ui = await $.ui.mount({ ...PANE, props: atRows(rows), surface })

      expect(await ui.find({ type: 'Text', text: /INSERT COIN/ })).toBeDefined()
      expect(await ui.find({ key: 'game:snake' })).toBeDefined()
      expect(await ui.find({ key: 'game:stack-dive' })).toBeDefined()
      expect(await ui.find({ key: 'game:slot-3' })).toBeDefined()
      // The marquee names Side Quest: in the top border in S, above the screen in M and L.
      if (rows < 34) expect(await ui.find({ type: 'Text', text: /S I D E {3}Q U E S T/ })).toBeDefined()
      if (rows >= 22) {
        expect(await ui.find({ type: 'Text', text: /S E L E C T {3}G A M E/ })).toBeDefined()
        expect(await ui.find({ type: 'Text', text: /\(1\)/ })).toBeDefined()
      }
      await ui.unmount()
    }
  }
})

test('a game row is a Button with its digit as hotkey', async $ => {
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const snake = await ui.find({ key: 'game:snake' })

    expect(snake?.props.hotkey).toBe('1')
    expect(snake?.text).toMatch(/SNAKE \.+ HI 00000/)
    await ui.unmount()
  }
})

test('picking a game opens it, Menu goes back', async $ => {
  for (const surface of SURFACES) {
    for (const rows of TIERS) {
      const ui = await $.ui.mount({ ...PANE, props: atRows(rows), surface })

      await ui.press({ key: 'game:slot-3' })
      expect((await ui.find({ type: 'Text', text: /COMING SOON/ }))?.text).toContain('COMING SOON')
      // In S and M the Button reads "(M) MENU"; in L and XL it is the key, its label below.
      expect((await ui.find({ key: 'back' }))?.text).toBe(rows < 28 ? '(M) MENU' : '(M)')

      await ui.press({ key: 'back' })
      expect(await ui.find({ type: 'Text', text: /INSERT COIN/ })).toBeDefined()
      await ui.unmount()
    }
  }
})

test('the MENU key reads "(M) MENU": M is a hotkey off the terminal, a ui.key hook on it', async $ => {
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    await ui.press({ key: 'game:slot-3' })
    const back = await ui.find({ key: 'back' })

    expect(back?.props.hotkey).toBe(surface === 'terminal' ? undefined : 'm')
    await ui.press({ key: 'back' })
    await ui.unmount()
  }
})

test('too small for the cabinet, the pane says so, and the menu comes back as it grows', async $ => {
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, props: { ...atRows(6), bodyColumns: 40 }, surface })

    expect(await ui.find({ type: 'Text', text: /P A N E {3}T O O {3}S M A L L/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /MAKE THE WINDOW TALLER/ })).toBeDefined()
    expect(await ui.find({ key: 'game:snake' })).toBeUndefined()

    await ui.redraw({ ...PANE.props, bodyColumns: 14, scroll: { offset: 0, bodyRows: 14 } })
    expect(await ui.find({ type: 'Text', text: /WIDER/ })).toBeDefined()

    await ui.redraw(PANE.props)
    expect(await ui.find({ type: 'Text', text: /INSERT COIN/ })).toBeDefined()
    expect(await ui.find({ key: 'game:snake' })).toBeDefined()
    await ui.unmount()
  }
})

test('where the size is not counted in cells, the cabinet draws whatever it says', async $ => {
  for (const surface of ['vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, props: atRows(2), surface })

    expect(await ui.find({ type: 'Text', text: /T O O|TOO SMALL/ })).toBeUndefined()
    expect(await ui.find({ key: 'game:snake' })).toBeDefined()
    await ui.unmount()
  }
})

test('in a bigger pane the cabinet sits in the middle: across everywhere, down where rows are cells', async $ => {
  const wide = { ...atRows(50), bodyColumns: 96 }
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, props: wide, surface })
    const root = (await ui.drawn()) as unknown as { props: Record<string, unknown> }
    expect(root.props).toMatchObject({ alignItems: 'center', justifyContent: 'center', minHeight: 50 })

    await ui.press({ key: 'game:snake' })
    const board = (await ui.drawn()) as unknown as { props: Record<string, unknown> }
    expect(board.props).toMatchObject({ alignItems: 'center', minHeight: 50 })
    await ui.press({ key: 'back' })
    await ui.unmount()
  }
  for (const surface of ['vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, props: wide, surface })
    const root = (await ui.drawn()) as unknown as { props: Record<string, unknown> }
    expect(root.props.alignItems).toBe('center')
    expect(root.props.minHeight).toBeUndefined()
    await ui.unmount()
  }
})

test('the too-small title blinks by its color, as the board\'s prompts do', async ($, on) => {
  const clock = mock.clock(on)
  const ui = await $.ui.mount({ ...PANE, props: atRows(6), surface: 'terminal' })
  const title = async () => (await ui.find({ type: 'Text', text: /^P A N E {3}T O O {3}S M A L L$/ }))?.props.color

  expect(await title()).toBe('#ffe600')
  await clock.advance(500)
  expect(await title()).toBe('#2a2a40')
  await clock.advance(500)
  expect(await title()).toBe('#ffe600')

  await ui.redraw(PANE.props)
  expect(await ui.find({ type: 'Text', text: /INSERT COIN/ })).toBeDefined()
  await ui.unmount()
})

test('a minimized pane on the desktop is small on purpose: no too-small screen there', async $ => {
  const ui = await $.ui.mount({ ...PANE, props: { ...atRows(6), placement: 'widget' }, surface: 'desktop' })

  expect(await ui.find({ type: 'Text', text: /T O O|TOO SMALL/ })).toBeUndefined()
  expect(await ui.find({ key: 'game:snake' })).toBeDefined()
  await ui.unmount()
})

test('/side-quest opens the pane', async ($, on) => {
  const opened: string[] = []
  const grounds: unknown[] = []
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.open', (_, e) => {
    opened.push(e.id)
    grounds.push(e.backgroundColor)
    return { value: { isPlaced: true } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const result = await $.command.run({
    command: 'side-quest',
    args: '',
    origin: { kind: 'composer' },
    presentation: { isFullscreen: true, columns: 160 },
  })

  expect(opened).toEqual(['side-quest'])
  // The cabinet's dark screen.
  expect(grounds).toEqual(['#07070f'])
  expect(result.text).toMatch(/Side Quest is open/)
})
