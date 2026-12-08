// Strategy boundary for opening an item row in the panel.
// Default ('native-home') jumps straight to Orca's native Home item detail via deep link.
// Switching the mode to 'inline' later lets the panel show an inline detail view while delegating
// only answering/replying to the native Home detail pane without rewiring row interactions.
import type { BotItem } from '../protocol'

export type ItemOpenMode = 'native-home' | 'inline'

export const DEFAULT_ITEM_OPEN_MODE: ItemOpenMode = 'native-home'

export type ItemOpenTarget = Pick<BotItem, 'number' | 'bot' | 'botId'>

export type ItemOpenActions = {
  openNativeHome: (item: ItemOpenTarget) => Promise<void>
  toggleInlineDetail: (item: ItemOpenTarget) => Promise<void>
}

export type ItemOpener = {
  readonly mode: ItemOpenMode
  /** Activates an item row (opens native Home detail in 'native-home', toggles inline detail in 'inline'). */
  openItem: (item: ItemOpenTarget) => Promise<void>
  /** Opens the answer/reply surface (native Home detail in both modes). */
  openAnswer: (item: ItemOpenTarget) => Promise<void>
}

export function createItemOpener(mode: ItemOpenMode, actions: ItemOpenActions): ItemOpener {
  return {
    mode,
    openItem: (item) => (mode === 'native-home' ? actions.openNativeHome(item) : actions.toggleInlineDetail(item)),
    openAnswer: (item) => actions.openNativeHome(item)
  }
}
