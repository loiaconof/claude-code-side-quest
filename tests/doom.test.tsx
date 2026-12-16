import type { On, PromptEditInput, PromptEditResult, UiBlitArgs } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Mounted } from 'claude-code/testing'

import { cabinetFor } from '../hooks/cabinet'
import { layoutFor } from '../hooks/games/doom/screen'
import { DOOM_STAND_IN } from './fixtures/doom-stand-in'

// Freedoom in the pane. The test kit reads no files for a plugin, so the
// real engine cannot load its IWAD here. The first tests see it fail, and the
// screens around it; the others compile a stand-in engine in its place
// (fixtures/doom-stand-in.c) and play the pane with it. Keys cannot be tested
// here, as the kit raises no ui.key: the real engine and its keys are played
// by hand in a live terminal.

/** How long a test waits for the engine, in real time: compiling it takes real time, longer on a slow runner. */
const WAIT_MS = 15_000

/** Moves the mock clock by `step` until `isDone`, or WAIT_MS of real time pass. */
async function until(clock: { advance: (ms: number) => Promise<unknown> }, isDone: () => Promise<boolean>, step = 50) {
  const deadline = performance.now() + WAIT_MS
  while (!(await isDone()) && performance.now() < deadline) await clock.advance(step)
}

const PANE = {
  plugin: 'side-quest',
  component: 'Pane',
  requestId: 'side-quest',
  props: {
    title: 'Side Quest',
    isFocused: true,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 28 },
    view: {},
  },
} as const

test('the menu lists Freedoom, ready to play', async $ => {
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const row = await ui.find({ key: 'game:doom' })

    expect(row?.props.hotkey).toBe('3')
    expect(row?.text).toMatch(/FREEDOOM \.+ PLAY/)
    await ui.unmount()
  }
})

test('off the terminal Freedoom says where it plays, and MENU goes back', async $ => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'game:doom' })

  expect(await ui.find({ type: 'Text', text: /FREEDOOM PLAYS/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /IN THE TERMINAL/ })).toBeDefined()
  expect(await ui.find({ type: 'Raster' })).toBeUndefined()

  await ui.press({ key: 'back' })
  expect(await ui.find({ type: 'Text', text: /INSERT COIN/ })).toBeDefined()
  await ui.unmount()
})

test('on the terminal, beside the chat, Freedoom sits in the cabinet of the other games, and an engine that cannot start says why', { timeoutMs: 30_000 }, async ($, on) => {
  const clock = mock.clock(on)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'game:doom' })
  expect(await ui.find({ type: 'Text', text: /LOADING FREEDOOM/ })).toBeDefined()
  // Loading goes on after the drawing (compiling the engine takes real time);
  // the pane is drawn again from a timer once it is done.
  await until(clock, async () => (await ui.find({ type: 'Text', text: /FREEDOOM STOPPED/ })) !== undefined)

  // The cabinet of the other games, at their size: the marquee above the
  // screen, the deck and the base under it, the MENU Button on the deck.
  const { width } = cabinetFor(PANE.props.bodyColumns, PANE.props.scroll.bodyRows)
  const [top, bottom, base] = [await topRow(ui), await row(ui, '╞═+ A D STRAFE'), await row(ui, '└')]
  for (const one of [top, bottom, base]) expect([...one].length).toBe(width)
  expect(top).toMatch(/FREEDOOM/)
  expect(base).toMatch(/SPACE FIRE/)
  expect(await ui.find({ type: 'Text', text: /┌─+┐/ })).toBeDefined()
  expect((await ui.find({ key: 'back' }))?.text).toBe('(M)')

  // Here the IWAD cannot be read: the screen says the engine stopped, and why, with N to try again.
  expect(await ui.find({ type: 'Text', text: /FREEDOOM STOPPED/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /fs\.stat/ })).toBeDefined()
  expect((await ui.find({ key: 'doom:new' }))?.text).toBe('(N)')

  await ui.press({ key: 'back' })
  expect(await ui.find({ type: 'Text', text: /INSERT COIN/ })).toBeDefined()
  await ui.unmount()
})

/**
 * The stand-in engine compiled in the real one's place, and an IWAD of a few
 * bytes for it. The kit paints no frames, and a blit resolves once its cells
 * are a frame, so the test takes each blit in the host's place. Returns the
 * blits taken.
 */
function standIn(on: On): UiBlitArgs[] {
  const blits: UiBlitArgs[] = []
  on('wasm.compile', ($, e, next) => next({ ...e, base64: DOOM_STAND_IN }))
  on('fs.stat', () => ({ value: { kind: 'file' as const, size: 8, mtimeMs: 0, isLink: false } }))
  on('fs.read', () => ({ value: { base64: btoa('stand-in') } }))
  on('ui.blit', ($, e) => {
    blits.push(e)

    return { value: {} }
  })

  return blits
}


type Pane = Mounted<'terminal', 'Pane'>

/** Picks Freedoom (again, if an engine before stopped) and waits for its view. */
async function play(ui: Pane, clock: ReturnType<typeof mock.clock>) {
  await ui.press({ key: 'game:doom' })
  if (await ui.find({ key: 'doom:new' })) await ui.press({ key: 'doom:new' })
  await until(clock, async () => (await ui.find({ type: 'Raster' })) !== undefined)
}

/** The longest Text that starts with `start`: a row of the cabinet holds a Text for each run of it. */
async function row(ui: Pane, start: string) {
  const found = await ui.findAll({ type: 'Text', text: new RegExp(`^${start}`) })

  return found.map(one => one.text).sort((one, other) => other.length - one.length)[0] ?? ''
}

/** The screen's top border: the name, the level and the numbers, under the marquee or on top in the whole window. */
const topRow = (ui: Pane) => row(ui, '[╒╞]═+ (FREEDOOM|PAUSED|HP)')

/** The cells a blit painted. */
const cellsOf = (blit: UiBlitArgs | undefined) => (blit as { cells?: string } | undefined)?.cells ?? ''

test('Freedoom plays in a Raster in the middle of the screen, its numbers in the top border', { timeoutMs: 30_000 }, async ($, on) => {
  const clock = mock.clock(on)
  const blits = standIn(on)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await play(ui, clock)

  const raster = await ui.find({ type: 'Raster' })
  const { view } = layoutFor(cabinetFor(PANE.props.bodyColumns, PANE.props.scroll.bodyRows))!
  expect(raster?.props.columns).toBe(view.columns)
  expect(raster?.props.rows).toBe(view.rows)
  expect(await topRow(ui)).toMatch(/FREEDOOM.*E1M1.*HP 100 {2}AR 0 {2}AMMO 50/)

  // The clock paints a frame into it on each run: each tic, 35 frames a second.
  const before = blits.length
  await clock.advance(1000)
  const painted = blits.slice(before)
  expect(painted.length).toBeGreaterThanOrEqual(30)
  for (const one of painted) {
    expect(one).toMatchObject({ requestId: PANE.requestId, key: 'doom:view', columns: view.columns, rows: view.rows })
    expect(atob(cellsOf(one)).length).toBe(view.columns * view.rows * 12)
  }
  // The stand-in flips its color frame by frame: frames that follow differ.
  expect(cellsOf(painted[0])).not.toBe(cellsOf(painted[1]))
  await ui.unmount()
})

test('Freedoom stands still while the pane lacks the keys, and says PAUSED', { timeoutMs: 30_000 }, async ($, on) => {
  const clock = mock.clock(on)
  const blits = standIn(on)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await play(ui, clock)

  await ui.redraw({ ...PANE.props, isFocused: false })
  expect(await topRow(ui)).toMatch(/FREEDOOM.*PAUSED/)
  const paused = blits.length
  await clock.advance(1000)
  expect(blits.length).toBe(paused)

  await ui.redraw(PANE.props)
  await clock.advance(500)
  expect(blits.length).toBeGreaterThan(paused)
  await ui.unmount()
})

test('the menu keeps the game, and a pane too small for it waits', { timeoutMs: 30_000 }, async ($, on) => {
  const clock = mock.clock(on)
  standIn(on)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await play(ui, clock)

  await ui.press({ key: 'back' })
  expect(await ui.find({ type: 'Text', text: /INSERT COIN/ })).toBeDefined()
  // Back to it: the same game, no loading.
  await ui.press({ key: 'game:doom' })
  expect(await ui.find({ type: 'Raster' })).toBeDefined()

  await ui.redraw({ ...PANE.props, bodyColumns: 14 })
  expect(await ui.find({ type: 'Raster' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /WIDER/ })).toBeDefined()

  await ui.redraw(PANE.props)
  expect(await ui.find({ type: 'Raster' })).toBeDefined()
  await ui.unmount()
})

test('quitting Doom ends the game: GAME OVER, and N starts a new one', { timeoutMs: 30_000 }, async ($, on) => {
  const clock = mock.clock(on)
  standIn(on)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await play(ui, clock)

  // The stand-in quits at ten seconds of its clock, as Quit Game does.
  await until(clock, async () => (await ui.find({ type: 'Text', text: /GAME OVER/ })) !== undefined, 500)
  expect(await ui.find({ type: 'Text', text: /GAME OVER/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /FREEDOOM STOPPED/ })).toBeUndefined()
  expect(await ui.find({ type: 'Raster' })).toBeUndefined()

  await ui.press({ key: 'doom:new' })
  await until(clock, async () => (await ui.find({ type: 'Raster' })) !== undefined)
  expect(await ui.find({ type: 'Raster' })).toBeDefined()
  expect(await topRow(ui)).toMatch(/HP 100/)
  await ui.unmount()
})

/** An edit of the empty prompt box as keys read at once make it: no one key, the text whole. */
const burst = (inputText: string): PromptEditInput => ({ origin: { kind: 'composer' }, text: '', cursor: 0, start: 0, end: 0, inputText })

/**
 * Edits the prompt box as the person does: the `prompt.edit` chain. The kit
 * raises it, though its types list no `prompt.edit` on a test's `$`, and has
 * no prompt box beneath: `promptBox` stands in for one.
 */
const editPrompt = ($: unknown, edit: PromptEditInput) =>
  ($ as { prompt: { edit: (e: PromptEditInput) => Promise<PromptEditResult> } }).prompt.edit(edit)

/**
 * The prompt box beneath the plugins: the edit's text spliced in, the cursor
 * after it. And the engine's record of the pane, which the kit keeps none of:
 * shown, unless `isShown` says it is behind another's tab.
 */
function promptBox(on: On, isShown = true) {
  on('prompt.edit', ($, e) => ({
    text: e.text.slice(0, e.start) + e.inputText + e.text.slice(e.end),
    cursor: e.start + e.inputText.length,
  }))
  on('ui.panes', () => ({ value: [{ id: 'side-quest', title: 'Side Quest', isShown, isFocused: false, isPlaced: true }] }))
}

test('keys read at once leave the pane for the prompt box: Freedoom plays them, the box keeps nothing, and the pane asks for the keys back', { timeoutMs: 30_000 }, async ($, on) => {
  const clock = mock.clock(on)
  standIn(on)
  promptBox(on)
  const opens: unknown[] = []
  on('ui.open', ($, e, next) => {
    opens.push(e)

    return next(e)
  })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await play(ui, clock)
  expect(await topRow(ui)).toMatch(/AMMO 50/)
  // Picked from the menu, Freedoom asks for the whole window.
  expect(opens).toEqual([expect.objectContaining({ id: 'side-quest', focus: true, placement: 'full' })])
  opens.length = 0

  // Space and W pressed together: one edit of two characters.
  expect(await editPrompt($, burst(' w'))).toEqual({ text: '', cursor: 0 })
  await clock.advance(200)
  expect(await topRow(ui)).toMatch(/AMMO 49/)
  expect(opens).toEqual([expect.objectContaining({ id: 'side-quest', focus: true })])

  // Space read with an arrow comes as an edit of its own, which ui.key never
  // heard: it is played, once the shot before is let go.
  await clock.advance(500)
  expect(await editPrompt($, { ...burst(' '), key: { key: ' ' } })).toEqual({ text: '', cursor: 0 })
  await clock.advance(200)
  expect(await topRow(ui)).toMatch(/AMMO 48/)
  expect(opens).toHaveLength(2)

  // W held in VS Code's terminal on macOS: a menu of its accents, and A after
  // it, come as one edit; they play as W and A.
  expect(await editPrompt($, burst('ŵa'))).toEqual({ text: '', cursor: 0 })
  expect(opens).toHaveLength(3)

  // A chord is the prompt's, and so is a paste, longer than any burst.
  expect((await editPrompt($, { ...burst('w'), key: { key: 'w', ctrl: true } })).text).toBe('w')
  const paste = 'a paste for the prompt'
  expect((await editPrompt($, burst(paste))).text).toBe(paste)
  expect(opens).toHaveLength(3)
  await ui.unmount()
})

test('in the whole window a catcher takes the keys: each played once, keys read at once each their own', { timeoutMs: 30_000 }, async ($, on) => {
  const clock = mock.clock(on)
  standIn(on)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal', props: { ...PANE.props, placement: 'full' } })
  await play(ui, clock)
  expect(await ui.find({ type: 'Client', key: 'doom:keys' })).toBeDefined()
  // The catcher is the ring's only stop: no Z button there.
  expect(await ui.find({ key: 'doom:seat' })).toBeUndefined()
  // Every cell of the window: the borders as wide as the pane, no marquee.
  expect([...(await topRow(ui))].length).toBe(PANE.props.bodyColumns)
  expect(await ui.find({ type: 'Text', text: /┌─+┐/ })).toBeUndefined()
  expect(await topRow(ui)).toMatch(/AMMO 50/)
  expect(await row(ui, '╞═+ Z EXIT FULL SCREEN')).toBeTruthy()

  const space = { type: 'doom-keys', recent: [{ seq: 1, key: ' ' }] }
  await ui.post(space, { in: 'doom:keys' })
  await clock.advance(500)
  expect(await topRow(ui)).toMatch(/AMMO 49/)
  // The same post again, as a later one repeats the last keys: nothing new.
  await ui.post(space, { in: 'doom:keys' })
  await clock.advance(500)
  expect(await topRow(ui)).toMatch(/AMMO 49/)
  // An arrow and Space read at once: one key, of two characters: Space fires.
  await ui.post({ type: 'doom-keys', recent: [...space.recent, { seq: 2, key: 'w ' }] }, { in: 'doom:keys' })
  await clock.advance(500)
  expect(await topRow(ui)).toMatch(/AMMO 48/)
  await ui.unmount()
})

test("beside the chat the deck's Z is a Button that asks for the whole window", { timeoutMs: 30_000 }, async ($, on) => {
  const clock = mock.clock(on)
  standIn(on)
  const opens: unknown[] = []
  on('ui.open', ($, e, next) => {
    opens.push(e)

    return next(e)
  })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await play(ui, clock)
  expect(await ui.find({ type: 'Client', key: 'doom:keys' })).toBeUndefined()
  const seat = await ui.find({ key: 'doom:seat' })
  expect(seat?.props).toMatchObject({ hotkey: 'z' })
  // The Button draws its hotkey itself, "z: ", over the deck's FULL.
  expect(await ui.find({ type: 'Text', text: /FULL/ })).toBeDefined()
  opens.length = 0
  await ui.press({ key: 'doom:seat' })
  expect(opens).toEqual([expect.objectContaining({ id: 'side-quest', placement: 'full' })])

  // Back to the menu by its button: the pane sits beside the chat again.
  opens.length = 0
  await ui.press({ key: 'back' })
  expect(opens).toHaveLength(1)
  expect(opens[0]).not.toHaveProperty('placement')
  await ui.unmount()
})

test("on Stack Dive's screen a key ui.key never heard (read with an arrow) is played as it comes back", async ($, on) => {
  promptBox(on)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'game:stack-dive' })
  const map = { type: 'Text', text: /M A P/ } as const
  expect(await ui.find(map)).toBeUndefined()

  // L opens the map, and again closes it: each edit is one turn of the key, no more.
  expect(await editPrompt($, { ...burst('l'), key: { key: 'l' } })).toEqual({ text: '', cursor: 0 })
  expect(await ui.find(map)).toBeDefined()
  expect(await editPrompt($, { ...burst('l'), key: { key: 'l' } })).toEqual({ text: '', cursor: 0 })
  expect(await ui.find(map)).toBeUndefined()
  await ui.unmount()
})

test("on Snake's screen a key Snake plays that went on is the pane's; one it does not play is the prompt's", async ($, on) => {
  promptBox(on)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'game:snake' })
  expect(await editPrompt($, { ...burst('w'), key: { key: 'w' } })).toEqual({ text: '', cursor: 0 })
  expect((await editPrompt($, { ...burst('x'), key: { key: 'x' } })).text).toBe('x')
  await ui.unmount()
})

test("a burst at the prompt is the prompt's on the menu", async ($, on) => {
  promptBox(on)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect((await editPrompt($, burst(' w'))).text).toBe(' w')
  await ui.unmount()
})

test("a burst at the prompt is the prompt's while the pane is behind another's tab", { timeoutMs: 30_000 }, async ($, on) => {
  const clock = mock.clock(on)
  standIn(on)
  promptBox(on, false)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await play(ui, clock)
  expect((await editPrompt($, burst(' w'))).text).toBe(' w')
  await ui.unmount()
})

test("a burst at the prompt is the prompt's while the pane has not held the keys", { timeoutMs: 30_000 }, async ($, on) => {
  const clock = mock.clock(on)
  standIn(on)
  promptBox(on)
  const ui = await $.ui.mount({ ...PANE, props: { ...PANE.props, isFocused: false }, surface: 'terminal' })
  await play(ui, clock)
  expect((await editPrompt($, burst(' w'))).text).toBe(' w')
  await ui.unmount()
})
