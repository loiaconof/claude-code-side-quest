import { describe, expect, test } from 'claude-code/testing'

import { bezel, center, marquee, scoreText, spaced } from '../hooks/arcade'

describe('the arcade look', () => {
  test('a score is five digits, zero-padded', () => {
    expect(scoreText(0)).toBe('00000')
    expect(scoreText(120)).toBe('00120')
    expect(scoreText(123456)).toBe('123456')
  })

  test('a marquee spaces its capitals when they fit', () => {
    expect(spaced('Game over')).toBe('G A M E   O V E R')
    expect(marquee('Game over', 20)).toBe('G A M E   O V E R')
    expect(marquee('Game over', 10)).toBe('GAME OVER')
  })

  test('centering keeps the exact width, cutting what is longer', () => {
    expect(center('AB', 6)).toBe('  AB  ')
    expect(center('ABC', 6)).toBe(' ABC  ')
    expect(center('ABCDEFGH', 4)).toBe('ABCD')
  })

  test('a bezel is as wide as asked, plus its two sides', () => {
    const frame = bezel(4)

    expect(frame.top).toBe('╔════╗')
    expect(frame.bottom).toBe('╚════╝')
    expect(frame.side).toBe('║')
  })
})
