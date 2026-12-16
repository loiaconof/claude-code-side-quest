import { describe, expect, test } from 'claude-code/testing'

import { BURST_GRACE_MS, BURST_MOST, ECHO_MS, NO_KEYS, burstKeys, drawnWith, editKey, isBurst, isEcho, isPanesBurst, keyName } from '../hooks/burst'

describe('keys read at once', () => {
  test('a burst is a key or more, and a paste longer than any burst is not one', () => {
    expect(isBurst('')).toBe(false)
    expect(isBurst(' ')).toBe(true)
    expect(isBurst(' w')).toBe(true)
    expect(isBurst('wd')).toBe(true)
    expect(isBurst('x'.repeat(BURST_MOST))).toBe(true)
    expect(isBurst('x'.repeat(BURST_MOST + 1))).toBe(false)
    // Counted in characters, not UTF-16 units.
    expect(isBurst('ò'.repeat(BURST_MOST))).toBe(true)
  })

  test("an accent macOS offers for a held letter plays as the letter; a letter of its own stays", () => {
    // The menu of accents for W, then A pressed: one edit, as VS Code's terminal sent it.
    expect(burstKeys('ŵa')).toEqual(['w', 'a'])
    expect(editKey('Ŵ')).toBe('W')
    expect(editKey('é')).toBe('e')
    expect(editKey('ß')).toBe('ß')
    expect(editKey('æ')).toBe('æ')
    // Two spaces made a period: the period plays no key, the space fires.
    expect(burstKeys('. ')).toEqual(['.', 'space'])
  })

  test('an edit of the key ui.key heard a moment ago is that key, late; another key, or later, is not', () => {
    const heard = { key: 'space', at: 1000 }
    expect(isEcho(heard, 'space', 1000 + ECHO_MS)).toBe(true)
    expect(isEcho(heard, 'space', 1000 + ECHO_MS + 1)).toBe(false)
    expect(isEcho(heard, 'w', 1010)).toBe(false)
    expect(isEcho(undefined, 'space', 1010)).toBe(false)
  })

  test('its characters are named as ui.key names them, and a key named already keeps its name', () => {
    expect(burstKeys(' wD\t\r\n')).toEqual(['space', 'w', 'D', 'tab', 'return', 'return'])
    expect(keyName('space')).toBe('space')
    expect(keyName('up')).toBe('up')
  })

  test("a burst is the pane's while it holds the keys, and a moment after it lets them go", () => {
    expect(isPanesBurst(NO_KEYS, 1000)).toBe(false)
    const held = drawnWith(NO_KEYS, true, 1000)
    expect(isPanesBurst(held, 5000)).toBe(true)
    // Drawn without the keys at 2000: the pane let them go then.
    const lost = drawnWith(held, false, 2000)
    expect(lost).toEqual({ isHeld: false, lostAt: 2000 })
    expect(BURST_GRACE_MS).toBeLessThan(250)
    expect(isPanesBurst(lost, 2000 + BURST_GRACE_MS)).toBe(true)
    expect(isPanesBurst(lost, 2000 + BURST_GRACE_MS + 1)).toBe(false)
    // Drawn again without them: they were let go at 2000 still.
    expect(drawnWith(lost, false, 2500)).toEqual({ isHeld: false, lostAt: 2000 })
  })
})
