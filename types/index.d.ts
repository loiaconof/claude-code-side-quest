// The mod's state contract: every value it keeps in `$.state`.

/** The id of the game open in the pane, or '' while the menu shows. */
export type Screen = string

/** The best Snake score of this session: food eaten in one game. */
export type SnakeBest = number

/** One key the pane heard for the Snake board, numbered so the board takes it once. */
export type PaneKey = { seq: number; key: string }

/** The newest keys the pane heard for the Snake board, oldest first. */
export type SnakeKeys = PaneKey[]

declare module 'claude-code' {
  interface PluginState {
    'side-quest': {
      screen: Shaped<Screen>
      snakeBest: Shaped<SnakeBest>
      snakeKeys: Shaped<SnakeKeys>
    }
  }
}
