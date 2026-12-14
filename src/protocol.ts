// The panel <-> worker contract, declared once: src/panel.tsx and src/worker.ts both read it.
export type ItemStatus = 'needs_you' | 'in_progress' | 'waiting' | 'planned'

/** One open item of one bot, reduced to what the item itself already shows. */
export type BotItem = {
  bot: string
  /** The owning bot's id, used to open this item in Orca's native Home tab via deep link. */
  botId?: string | null
  number: number
  status: ItemStatus
  title: string
  /** The question the bot asked, when it asked one. */
  question: string | null
  /** True when the bot attached one or more structured decisions (`--ask` / `question.decisions`). */
  hasDecisions: boolean
  /** What the item waits on, when it waits. */
  waitsOn: string | null
  /** The event of the question the bot asks now: an answer is tied to it, a new question is not. */
  questionId: string | null
  /** The reply the bot recommends when it asks one question: what the row offers in one gesture. */
  quickReply: { question: string; label: string } | null
  /** When an answer to that question left this panel, while the bot has not taken it yet. */
  answeredAt: number | null
  createdAt: number
  /** The chat the item belongs to, whose workspace a press opens. */
  chatId: string | null
  /** The chat metadata from `orca bot item list --json`, when attached to the item. */
  chat: ItemChat | null
  /** Links attached to the item (such as `dispatch` worker links and their live state). */
  links: ItemLink[]
  /** The bot group whose room the item was raised in, by id; null for one of the bot's own chats. */
  groupId: string | null
  /** The first deadline the title, question or waits-on note names, or null. */
  deadline: Deadline | null
  /** The pull requests the bot linked to the item, as Orca last checked them. */
  prs: LinkedPr[]
  /** Set aside until then, in Orca or in this panel; null when it is not. */
  snoozedUntil: number | null
}

/** Chat metadata reported on an item. */
export type ItemChat = {
  id: string
  kind: string | null
  title: string | null
}

/** A link attached to an item, keeping its kind, ref and state (notably for `dispatch` links). */
export type ItemLink = {
  kind: string
  ref: string | null
  state: string | null
}

/** Per-chat runtime state and unread flag from `orca worktree ps` under `botHome: true` workspaces. */
export type ChatActivity = {
  bot: string
  state: string | null
  unread: boolean
}

/** A pull request linked to an item; Orca fills its state when it has checked it, else only the ref. */
export type LinkedPr = {
  repo: string
  number: number
  url: string
  title: string | null
  state: 'open' | 'draft' | 'merged' | 'closed' | null
  checks: 'success' | 'failure' | 'pending' | null
}

export type Deadline = {
  /** As the row shows it, in the panel's language: `Dec 1`, `Friday`, or `Le 27/11`, `Vendredi`. */
  label: string
  /** The day it names, or null for a word such as "échéance" that names none. */
  at: number | null
  /** Announced as a deadline ("avant le 20/11") and already past. */
  overdue: boolean
}

/** One item to unfold, optionally with its description or history folds open. */
export type FocusRequest = { number: number; open?: ('detail' | 'history')[]; unfold?: boolean }

export type ItemDetail = {
  /** What the bot asks, at most five, each with the replies it offers (the recommended one marked). */
  decisions: { question: string; replies: { label: string; recommended: boolean }[] }[]
  /** Questions past the fifth, left to the chat. */
  moreDecisions: number
  /** The text that explains the ask: the question's own prose, else the bot's latest comment. Markdown. */
  explanation: string | null
  /** The item's description, Markdown as the bot wrote it. */
  description: string | null
  /** The activity, newest first, without what the explanation already shows. */
  history: { at: number; who: 'owner' | 'bot'; text: string }[]
}

/** A bot group, as Orca's Bots sidebar lists it: its name and its members, by bot name, in order. */
export type BotGroup = { id: string; name: string; members: string[] }

export type Board = {
  items: BotItem[]
  /** Bots whose items could not be read, with why. */
  failures: { bot: string; reason: string }[]
  loadedAt: number
  /** The bot groups on this computer, in the sidebar's order. */
  groups: BotGroup[]
  /** Each bot's mascot as Orca draws it, a data URL keyed by bot name; a bot without one is left out. */
  avatars: Record<string, string>
  /** Items this panel set aside, which it can bring back; one set aside in Orca is only shown. */
  snoozedHere: number[]
  /** Chat state and unread flags keyed by normalized `orcaSessionId`, or null when `worktree ps` failed. */
  chats: Record<string, ChatActivity> | null
  /** The paired Orca server each bot of another computer lives on, by bot name; this computer's bots are left out. */
  servers?: Record<string, string>
  /** Each bot's id keyed by bot name, for opening an item in Orca's native Home tab. */
  botIds?: Record<string, string>
}

/** Payload for `board.changed`: omits `avatars` when unchanged so icons are not re-sent every update. */
export type BoardUpdate = Omit<Board, 'avatars'> & {
  avatars?: Record<string, string>
}

declare module 'orca' {
  interface PluginRequests {
    /** Every open item of every bot on this computer, read through the `orca` CLI. */
    'board.load': { input: { force?: boolean }; output: Board }
    /** Reports whether an open panel is currently visible, so the worker can slow down polling when closed. */
    'panel.visibility': { input: { visible: boolean }; output: { ok: true } }
    /** Opens an item directly in Orca's native Home detail pane via `orca://bot/<botId>?botItem=<number>`. */
    'item.open': {
      input: { number: number; botId?: string | null; bot?: string }
      output: { opened: boolean; reason?: string }
    }
    /** One item's full content, as `orca bot item show` gives it. */
    'item.show': { input: { number: number; bot?: string }; output: ItemDetail }
    /** Focuses the bot's chat directly, or falls back to opening its workspace; a paired server's chat opens here. */
    'chat.open': { input: { chatId: string | null; bot?: string }; output: { opened: boolean; reason?: string } }
    /** Unfolds one item in every open panel: what a command or `orca plugin dev request` uses to show it. */
    'item.focus': { input: FocusRequest; output: { posted: boolean } }
    /** Sets an item aside until a time, or brings it back with null; kept in the plugin's own store. */
    'item.snooze': { input: { number: number; until: number | null }; output: Board }
  }
  interface PluginPanelEvents {
    'item.focus': FocusRequest
    /** What the bots show changed since the panel last heard. */
    'board.changed': BoardUpdate
  }
}
