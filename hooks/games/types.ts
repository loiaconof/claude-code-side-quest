// What every game's folder describes about itself, in its `manifest.ts`.

export type GameManifest = {
  /** Stable id, the same as the game's folder name: lowercase letters, digits and dashes. */
  id: string
  /** The name shown in the menu. */
  title: string
  /** One line describing the game. */
  blurb: string
  /** False until the game has been written: the menu shows it dimmed. */
  isReady: boolean
}
