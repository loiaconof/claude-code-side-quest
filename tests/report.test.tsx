import { expect, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

import { VERSION } from '../hooks/version'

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

const runReport = ($: Parameters<TestBody>[0]) =>
  $.command.run({
    command: 'side-quest',
    args: 'report',
    origin: { kind: 'composer' },
    presentation: { isFullscreen: true, columns: 160 },
  })

test('/side-quest report lists the versions, the system and the pane', async ($, on) => {
  on('session.version', () => ({ value: { version: '2.1.346', base: '2.1.346' } }))
  on('session.machine', () => ({
    value: {
      sysname: 'Darwin',
      release: '25.5.0',
      machine: 'arm64',
      packageManagers: [],
      runtimes: [],
    },
  }))

  // Draw the pane once, so the report knows its size.
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.unmount()

  const result = await runReport($)

  expect(result.text).toContain(`Side Quest: ${VERSION}`)
  expect(result.text).toContain('Claude Code: 2.1.346')
  expect(result.text).toContain('System: Darwin 25.5.0 arm64')
  expect(result.text).toContain('Pane: terminal, dock, 40x20 (columns x rows)')
  expect(result.text).toContain('Screen: menu')
  expect(result.text).toContain('issues/new?template=bug_report.yml')
})

test('the report goes on where the system cannot be read', async ($, on) => {
  on('session.version', () => ({ value: { version: '2.1.346' } }))
  on('session.machine', () => {
    throw new Error('hosted session')
  })

  const result = await runReport($)

  expect(result.text).toContain('System: unknown')
})

test('the menu shows the version', async $ => {
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })

    expect((await ui.find({ type: 'Text', text: /^V\d/ }))?.text).toBe(`V${VERSION}`)
    await ui.unmount()
  }
})
