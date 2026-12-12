import { expect, test } from 'claude-code/testing'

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

const SURFACES = ['terminal', 'desktop'] as const

test('the menu lists the games', async $ => {
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })

    expect((await ui.find({ type: 'Text', text: /SELECT GAME/ }))?.text).toBe('SELECT GAME')
    expect(await ui.find({ key: 'game:snake' })).toBeDefined()
    expect(await ui.find({ key: 'game:slot-3' })).toBeDefined()
    await ui.unmount()
  }
})

test('picking a game opens it, Menu goes back', async $ => {
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })

    await ui.press({ key: 'game:slot-2' })
    expect((await ui.find({ type: 'Text', text: /COMING SOON/ }))?.text).toBe('COMING SOON')

    await ui.press({ key: 'back' })
    expect(await ui.find({ type: 'Text', text: /SELECT GAME/ })).toBeDefined()
    await ui.unmount()
  }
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
