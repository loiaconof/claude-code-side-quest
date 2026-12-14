// Draws a cabinet row (see ./cabinet.ts) as one Text of colored runs. Both the
// pane and a game's Client board draw with it, each with its own `Text`.

import type { ElementConstructor, TextProps } from 'claude-code'

import type { Row } from './cabinet'

/** One row as a Text holding a Text per run: tests and readers find the row's words whole. */
export function drawRow(Text: ElementConstructor<TextProps>, row: Row) {
  return (
    <Text>
      {row.map(one => (
        <Text color={one.color} bold={one.bold ?? false} {...(one.background ? { backgroundColor: one.background } : {})}>
          {one.text}
        </Text>
      ))}
    </Text>
  )
}
