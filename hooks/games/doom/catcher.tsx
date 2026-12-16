// Freedoom's keys in the whole window. A pane seated full hears no key
// itself, and text it has no use for would leave it: this `Client`, focused
// there from the start (`autoFocus`), takes every key, Space and the arrows
// too, and posts them to the hooks module, which plays them as `ui.key` would
// have (`takeKey` in hooks/register.tsx). It draws one dark space.
//
// Two posts in one frame leave the later alone, so each post repeats the last
// CAUGHT_KEPT keys, numbered; the hooks module plays those it has not yet.

import type { ClientModule } from 'claude-code'

import { ARCADE } from '../../arcade'
import { CAUGHT_KEPT } from './keys'
import type { CatcherMessage, CaughtKey } from './keys'

type Local = { readonly seq: number; readonly recent: readonly CaughtKey[] }

const Catcher: ClientModule<null, Local> = (_props, surface) => {
  surface.onKey(event => {
    if (event.ctrl || event.meta) return
    const current = surface.state ?? { seq: 0, recent: [] }
    const seq = current.seq + 1
    const recent = [...current.recent, { seq, key: event.key }].slice(-CAUGHT_KEPT)
    surface.setState({ seq, recent })
    surface.post({ type: 'doom-keys', recent } satisfies CatcherMessage)
  })

  return surface.elements.Text({ color: ARCADE.screen, children: ' ' })
}

export default Catcher
