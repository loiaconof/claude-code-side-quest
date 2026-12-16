// The games the menu lists, in menu order.
//
// Each game is a folder in this one, hooks/games/<game>/, with a
// `manifest.ts` that describes it (see GameManifest in ./types). The hooks
// module cannot list folders, so each folder's manifest is imported here.
//
// To add a game: make its folder, import its manifest below, and have
// hooks/register.tsx draw it when it is picked.

import { manifest as doom } from './doom/manifest'
import { manifest as snake } from './snake/manifest'
import { manifest as stackDive } from './stack-dive/manifest'
import type { GameManifest } from './types'

export type { GameManifest } from './types'

export const GAMES: readonly GameManifest[] = [snake, stackDive, doom]
