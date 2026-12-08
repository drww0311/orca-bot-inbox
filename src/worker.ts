// The plugin's worker: reads every bot's open items through the `orca` CLI, since no host method
// lists them, and keeps reading them while Orca runs, to count what waits on you in the status bar
// and notify what newly does. It answers, changes and closes nothing; it stores only the snoozes.
import type { OrcaWorkerApi } from 'orca/worker'
import { needsAttention, normalizeChatId, toBotItem } from './items.ts'
import { toItemDetail } from './detail.ts'
import { resolveLanguage, setLanguage, t } from './i18n.ts'
import type { Board, BotGroup, BotItem, ChatActivity, ItemDetail } from './protocol.ts'
import { botAvatars } from './server/avatars.ts'
import { botItemDeepLink, openDeepLink } from './server/deep-link.ts'
import { run } from './server/exec.ts'
import { storedGroups, type StoredGroup } from './server/groups.ts'
import { orcaCommand } from './server/orca-cli.ts'

/** Pages of 100, the CLI's maximum; a bot past this many open items is cut short. */
const PAGE = 100
const MAX_PAGES = 5
const PARALLEL = 3

type Runner = (args: string[]) => Promise<string>

// where the CLI is does not change while Orca runs: looked up once, on the first call
let orcaPath: string | undefined
const orcaCli: Runner = (args) => run((orcaPath ??= orcaCommand()), args)

type Envelope<T> = { ok?: boolean; result?: T; error?: { message?: string } }

async function cli<T>(runner: Runner, args: string[]): Promise<T> {
  const parsed = JSON.parse(await runner([...args, '--json'])) as Envelope<T>
  if (parsed.ok === false || parsed.result === undefined) throw new Error(parsed.error?.message ?? 'no result')
  return parsed.result
}

/**
 * The Orca server a command runs on: null for this computer's own Orca, else the paired server's
 * name (`--environment`), as `orca bot list` names the server a bot lives on (`server.on`).
 */
export type Environment = string | null

/** `--environment <server>` for a bot on a paired server; nothing for one on this computer. */
export const onServer = (args: string[], environment: Environment): string[] =>
  environment ? [...args, '--environment', environment] : args

type BotRef = { id: string; rawId: string | null; name: string; environment: Environment }

/**
 * Every bot `orca bot list` names, with its id and the server it lives on: groups name their
 * members by id, the CLI by name. On a computer paired to another Orca, the list also holds that
 * server's bots, each with `server: { name, on }`; their items are read on that server, since this
 * computer's Orca has no bot by that name.
 */
async function botRefs(runner: Runner): Promise<BotRef[]> {
  const { bots } = await cli<{ bots?: { id?: unknown; name?: unknown; server?: { on?: unknown } | null }[] }>(runner, [
    'bot',
    'list'
  ])
  return (bots ?? []).flatMap((bot) =>
    typeof bot.name === 'string'
      ? [
          {
            id: typeof bot.id === 'string' ? bot.id : bot.name,
            rawId: typeof bot.id === 'string' && bot.id.trim() ? bot.id.trim() : null,
            name: bot.name,
            environment: typeof bot.server?.on === 'string' && bot.server.on ? bot.server.on : null
          }
        ]
      : []
  )
}

/** The groups as the panel shows them: members by name, a group with no bot left out. */
export function boardGroups(groups: readonly StoredGroup[], names: ReadonlyMap<string, string>): BotGroup[] {
  return groups.flatMap((group) => {
    const members = group.memberIds.flatMap((id) => names.get(id) ?? [])
    return members.length ? [{ id: group.id, name: group.name, members }] : []
  })
}

/** Each item raised in a group's room, tied to that group by the chat session it lives in. */
export function withGroups(
  items: readonly BotItem[],
  groups: readonly StoredGroup[],
  shown: readonly BotGroup[]
): BotItem[] {
  // a group the panel cannot name ties no row to it: the row and its Open chat then agree
  const named = new Set(shown.map((group) => group.id))
  const roomOf = new Map(
    groups
      .filter((group) => named.has(group.id))
      .flatMap((group) => group.sessionIds.map((session) => [session, group.id] as const))
  )
  return items.map((item) => {
    const groupId = item.chatId === null ? undefined : roomOf.get(item.chatId)
    return groupId ? { ...item, groupId } : item
  })
}

async function openItems(
  runner: Runner,
  bot: string,
  environment: Environment = null
): Promise<{ items: BotItem[]; cut: boolean }> {
  const items: BotItem[] = []
  let cursor: string | null = null
  for (let page = 0; page < MAX_PAGES; page++) {
    const args = ['bot', 'item', 'list', '--bot', bot, '--limit', String(PAGE)]
    if (cursor) args.push('--cursor', cursor)
    const result = await cli<{ items?: unknown[]; nextCursor?: unknown }>(runner, onServer(args, environment))
    for (const raw of result.items ?? []) {
      const item = toBotItem(bot, raw as Parameters<typeof toBotItem>[1])
      if (item) items.push(item)
    }
    cursor = typeof result.nextCursor === 'string' ? result.nextCursor : null
    if (!cursor) break
  }
  return { items, cut: cursor !== null }
}

type RawWorktreeAgent = {
  orcaSessionId?: unknown
  state?: unknown
  activity?: { unread?: unknown } | null
}

type RawWorktree = {
  botHome?: unknown
  bot?: unknown
  worktreeId?: unknown
  unread?: unknown
  agents?: unknown
}

/**
 * Extracts per-chat state and unread flags from `orca worktree ps --limit 100 --json` (`botHome: true` only).
 * A chat counts as unread only when its workspace itself is still unread (`worktree.unread === true`)
 * AND the agent's activity is unread, avoiding stale `activity.unread` flags left on background/Home tabs
 * after the user has already read the bot in Orca's sidebar.
 */
export function parseWorktreeChats(raw: unknown): Record<string, ChatActivity> {
  const worktrees = Array.isArray((raw as { worktrees?: unknown } | null)?.worktrees)
    ? ((raw as { worktrees: RawWorktree[] }).worktrees ?? [])
    : []
  const chats: Record<string, ChatActivity> = {}
  for (const worktree of worktrees) {
    if (worktree?.botHome !== true || typeof worktree.bot !== 'string' || !worktree.bot.trim()) continue
    const bot = worktree.bot.trim()
    const wsUnread = worktree.unread === true
    const agents = Array.isArray(worktree.agents) ? (worktree.agents as RawWorktreeAgent[]) : []
    for (const agent of agents) {
      if (typeof agent?.orcaSessionId !== 'string' || !agent.orcaSessionId.trim()) continue
      const key = normalizeChatId(agent.orcaSessionId)
      const state = typeof agent.state === 'string' && agent.state.trim() ? agent.state.trim() : null
      const unread = wsUnread && agent.activity?.unread === true
      const prev = chats[key]
      if (!prev) {
        chats[key] = { bot, state, unread }
      } else {
        chats[key] = {
          bot: prev.bot,
          state: prev.state === 'working' || state === 'working' ? 'working' : (state ?? prev.state),
          unread: prev.unread || unread
        }
      }
    }
  }
  return chats
}

async function loadChats(runner: Runner): Promise<Record<string, ChatActivity> | null> {
  try {
    return parseWorktreeChats(await cli<{ worktrees?: unknown[] }>(runner, ['worktree', 'ps', '--limit', '100']))
  } catch {
    return null
  }
}

export async function loadBoard(
  runner: Runner = orcaCli,
  avatars: (names: string[]) => Promise<Board['avatars']> = botAvatars,
  groups: () => Promise<StoredGroup[]> = storedGroups
): Promise<Board> {
  const [bots, chats] = await Promise.all([botRefs(runner), loadChats(runner)])
  const byId = new Map(bots.map((bot) => [bot.id, bot.name] as const))
  const names = bots.map((bot) => bot.name)
  const servers: Record<string, string> = {}
  const botIds: Record<string, string> = {}
  for (const bot of bots) {
    if (bot.environment) servers[bot.name] = bot.environment
    if (bot.rawId) botIds[bot.name] = bot.rawId
  }
  const items: BotItem[] = []
  const failures: Board['failures'] = []
  for (let at = 0; at < bots.length; at += PARALLEL) {
    await Promise.all(
      bots.slice(at, at + PARALLEL).map(({ name: bot, rawId, environment }) =>
        openItems(runner, bot, environment).then(
          (found) => {
            items.push(...found.items.map((item) => (!item.botId && rawId ? { ...item, botId: rawId } : item)))
            if (found.cut) failures.push({ bot, reason: t().cutAt(PAGE * MAX_PAGES) })
          },
          (error: unknown) =>
            void failures.push({ bot, reason: error instanceof Error ? error.message : String(error) })
        )
      )
    )
  }
  const stored = await groups().catch(() => [])
  const shown = boardGroups(stored, byId)
  return {
    items: withGroups(items, stored, shown),
    failures,
    loadedAt: Date.now(),
    groups: shown,
    avatars: await avatars(names).catch(() => ({})),
    snoozedHere: [],
    chats,
    servers,
    ...(Object.keys(botIds).length ? { botIds } : {})
  }
}

/**
 * The server an item, a chat or a bot of the last read lives on. The bot's name settles it when
 * the panel sends it; else the item's number or chat as the last read found them.
 */
export function environmentOf(
  board: Board | null,
  key: { bot?: string | null; number?: number; chatId?: string }
): Environment {
  const servers = board?.servers ?? {}
  const bot =
    key.bot ??
    board?.items.find((item) =>
      key.number !== undefined ? item.number === key.number : key.chatId !== undefined && item.chatId === key.chatId
    )?.bot
  return bot ? (servers[bot] ?? null) : null
}

export async function showItem(runner: Runner, number: number, environment: Environment = null): Promise<ItemDetail> {
  return toItemDetail(await cli(runner, onServer(['bot', 'item', 'show', String(number)], environment)))
}

/**
 * Resolves the owning bot id for an item and opens Orca's native Home detail pane via
 * `orca://bot/<botId>?botItem=<number>`.
 */
export async function openItemInHome(
  board: Board | null,
  key: { number: number; botId?: string | null; bot?: string },
  openUrl: (url: string) => Promise<{ opened: boolean; reason?: string }> = (url) => openDeepLink(url)
): Promise<{ opened: boolean; reason?: string }> {
  const listed = board?.items.find((entry) => entry.number === key.number && (!key.bot || entry.bot === key.bot))
  const botName = key.bot ?? listed?.bot
  const botId =
    (typeof key.botId === 'string' && key.botId.trim() ? key.botId.trim() : null) ??
    listed?.botId ??
    (botName ? (board?.botIds?.[botName] ?? null) : null)
  if (!botId) return { opened: false, reason: t().panel.itemNotOpened }
  const url = botItemDeepLink(botId, key.number)
  if (!url) return { opened: false, reason: t().panel.itemNotOpened }
  return openUrl(url)
}

/** One question of the item and the reply the person chose or wrote for it. */
export type Answer = { question: string; reply: string }

const MAX_REPLY = 1000
// control characters would break the bot's reading of the message, or pass for a new line of it
const clean = (text: string) => text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim()

/** The message the bot reads in the item's chat: whose answer it is, to what, and what to do with it. */
export function answerBody(number: number, title: string, answers: readonly Answer[]): string {
  return t().answerBody(number, title, answers)
}

/**
 * Sends the person's answer into the chat that owns the item, as Orca's mail between bots does: no
 * host or CLI call answers a question as the owner, so the bot reads it as a message and goes on.
 * The item is read again first, so an answer never lands on a question already settled.
 */
export async function answerItem(
  runner: Runner,
  number: number,
  answers: readonly Answer[],
  alreadyAnswered: string | null = null,
  environment: Environment = null
): Promise<{ sent: boolean; reason?: string; question?: string }> {
  const given = answers
    .map((answer) => ({ question: clean(answer.question), reply: clean(answer.reply).slice(0, MAX_REPLY) }))
    .filter((answer) => answer.reply)
  if (!given.length) return { sent: false, reason: t().pickAnAnswer }
  const { item } = await cli<{
    item?: { status?: unknown; title?: unknown; owner?: { name?: unknown }; question?: { eventId?: unknown } | null }
  }>(runner, onServer(['bot', 'item', 'show', String(number)], environment))
  const bot = item?.owner?.name
  if (item?.status !== 'needs_you' || typeof bot !== 'string') return { sent: false, reason: t().noLongerNeedsYou }
  const question = typeof item.question?.eventId === 'string' ? item.question.eventId : ''
  if (question && question === alreadyAnswered) return { sent: false, reason: t().alreadyAnswered(bot) }
  const title = typeof item.title === 'string' ? item.title : ''
  // on a paired server the item and its bot live there: the mail is sent there, as by a bot of it
  await cli(
    runner,
    onServer(
      [
        'orchestration',
        'send',
        '--from',
        'plugin:bot-inbox',
        '--to',
        `bot:${bot}`,
        '--type',
        'status',
        '--item',
        String(number),
        '--subject',
        t().answerSubject(number),
        '--body',
        answerBody(number, title, given)
      ],
      environment
    )
  )
  return { sent: true, question }
}

type OpenWorkspace = (workspaceId: string) => Promise<unknown>

/** The rows of `workspace.list` this plugin reads: every workspace on every host Orca reaches. */
type ListWorkspaces = () => Promise<{ id: string; path: string; hostId: string | null; kind?: string }[]>

/**
 * The id this Orca opens a paired server's workspace by. A folder workspace keeps its id
 * (`folder:<id>`) on every host Orca lists. A Git worktree's id (`<repo>::<path>`) is that
 * server's own; this Orca names it by the host-qualified id `workspace.list` gives, found by the
 * worktree's path on a `runtime:` host. When none matches, the server's own id is tried.
 */
export async function localWorkspaceId(workspaceId: string, list?: ListWorkspaces): Promise<string> {
  const at = workspaceId.indexOf('::')
  if (workspaceId.startsWith('folder:') || at < 0 || !list) return workspaceId
  const path = workspaceId.slice(at + 2)
  const rows = await list().catch(() => [])
  const row = rows.find((row) => row.kind !== 'folder' && row.path === path && row.hostId?.startsWith('runtime:'))
  return row?.id ?? workspaceId
}

/**
 * Focuses the bot's chat tab directly via `orca bot chats open <chatId> --bot <name> --focus`.
 * Falls back to `workspace.open` (via `orca agent list`, then `botHome` in `orca worktree ps`)
 * when `chatId` is missing or the direct command fails.
 * A chat of a group's room opens the group's home first, where Orca shows the room.
 * A chat of a bot on a paired server is listed by that server (`--environment`) and opened here:
 * the direct focus would act on that server's own window, so it is skipped.
 */
export async function openChat(
  runner: Runner,
  open: OpenWorkspace,
  chatId: string | null,
  bot?: string,
  groups: readonly StoredGroup[] = [],
  environment: Environment = null,
  list?: ListWorkspaces
): Promise<{ opened: boolean; reason?: string }> {
  const cleanChatId = typeof chatId === 'string' && chatId.trim() ? chatId.trim() : null
  const cleanBot = typeof bot === 'string' && bot.trim() ? bot.trim() : null
  const home = cleanChatId ? groups.find((group) => group.sessionIds.includes(cleanChatId))?.workspaceId : undefined
  // a chat of a group's room opens the group's home, where Orca shows the room; a home that is gone falls through
  if (
    home &&
    (await open(home).then(
      () => true,
      () => false
    ))
  )
    return { opened: true }
  if (cleanChatId && cleanBot && !environment) {
    try {
      const out = await runner(['bot', 'chats', 'open', cleanChatId, '--bot', cleanBot, '--focus', '--json'])
      if (out.trim()) {
        const parsed = JSON.parse(out) as Envelope<unknown>
        if (parsed.ok === false) throw new Error(parsed.error?.message ?? 'failed to open chat')
      }
      return { opened: true }
    } catch {
      // fall through to workspace.open
    }
  }
  if (cleanChatId) {
    try {
      const { agents } = await cli<{ agents?: { orcaSessionId?: unknown; worktreeId?: unknown }[] }>(
        runner,
        onServer(['agent', 'list'], environment)
      )
      const target = normalizeChatId(cleanChatId)
      const workspaceId = agents?.find(
        (agent) => typeof agent.orcaSessionId === 'string' && normalizeChatId(agent.orcaSessionId) === target
      )?.worktreeId
      if (typeof workspaceId === 'string') {
        await open(environment ? await localWorkspaceId(workspaceId, list) : workspaceId)
        return { opened: true }
      }
    } catch {
      // try botHome fallback below
    }
  }
  if (cleanBot) {
    try {
      const { worktrees } = await cli<{ worktrees?: RawWorktree[] }>(
        runner,
        onServer(['worktree', 'ps', '--limit', '100'], environment)
      )
      const workspaceId = worktrees?.find(
        (worktree) => worktree?.botHome === true && worktree.bot === cleanBot
      )?.worktreeId
      if (typeof workspaceId === 'string') {
        await open(environment ? await localWorkspaceId(workspaceId, list) : workspaceId)
        return { opened: true }
      }
    } catch {
      // report gone below
    }
  }
  return { opened: false, reason: t().chatGone }
}

/** Snoozes kept by this plugin, by item number, with the time each one ends. */
export type Snoozes = Record<string, number>

/** This panel's snoozes on top of Orca's: the later date holds, an ended one is ignored. */
export function withSnoozes(board: Board, snoozes: Snoozes, now: number): Board {
  const snoozedHere: number[] = []
  const items = board.items.map((item) => {
    const until = snoozes[String(item.number)]
    if (typeof until !== 'number' || until <= now) return item
    snoozedHere.push(item.number)
    return { ...item, snoozedUntil: Math.max(until, item.snoozedUntil ?? 0) }
  })
  return { ...board, items, snoozedHere }
}

/** Answers sent from this panel, by item number: the question they answered and when they left. */
export type Answered = Record<string, { question: string; at: number }>

/**
 * An item whose current question this panel already answered waits on its bot, not on you, until
 * the bot moves it or asks something else; then the record no longer matches and is ignored.
 */
export function withAnswers(board: Board, answered: Answered): Board {
  const items = board.items.map((item) => {
    const sent = answered[String(item.number)]
    if (!sent || item.status !== 'needs_you' || item.questionId === null || sent.question !== item.questionId)
      return item
    return {
      ...item,
      status: 'waiting' as const,
      answeredAt: sent.at,
      waitsOn: t().readingYourAnswer(item.bot, t().time(sent.at))
    }
  })
  return { ...board, items }
}

/** What waits on you now: the items that ask for you (or await confirmation), less those set aside. */
export function waitingOnYou(board: Board, now: number): BotItem[] {
  return board.items.filter((item) => needsAttention(item, now, board.chats))
}

/** The status bar item: a count you can read at a glance, coloured only when something waits. */
export function attentionLine(
  waiting: readonly BotItem[],
  unread: readonly string[] = []
): {
  text: string
  tone: 'neutral' | 'warning'
  tooltip: string
} {
  const bots = new Set(waiting.map((item) => item.bot)).size
  // a bot that could not be read may hold more: the count says it is a floor
  const partial = unread.length ? '+' : ''
  const missing = unread.length ? `\n${t().unreadable(unread)}` : ''
  if (!waiting.length) return { text: `Bots 0${partial}`, tone: 'neutral', tooltip: t().tooltipNothing(missing) }
  return {
    text: `Bots ${waiting.length}${partial}`,
    tone: 'warning',
    tooltip: t().tooltipWaiting(t().needYou(waiting.length), bots > 1 ? t().acrossBots(bots) : '', missing)
  }
}

/** The status bar item when no read succeeds: it says so instead of keeping a count it cannot vouch for. */
export const failedLine = (reason: string) => ({
  text: 'Bots !',
  tone: 'neutral' as const,
  tooltip: t().tooltipFailed(reason)
})

/** What newly waits on you since the last read; the first read only sets what is already known. */
export function arrivals(known: ReadonlyMap<number, string> | null, waiting: readonly BotItem[]): BotItem[] {
  return known === null ? [] : waiting.filter((item) => !known.has(item.number))
}

/**
 * What the next read compares against: what waits now, plus what an unreadable bot had, so its
 * items do not all read as new once it answers again.
 */
export function nextKnown(
  known: ReadonlyMap<number, string> | null,
  waiting: readonly BotItem[],
  unread: readonly string[]
): Map<number, string> {
  const next = new Map(waiting.map((item) => [item.number, item.bot] as const))
  for (const [number, bot] of known ?? []) if (unread.includes(bot)) next.set(number, bot)
  return next
}

/** One notification for one arrival, a single summary for several. */
export function notificationOf(items: readonly BotItem[]): { title: string; body: string } | null {
  if (!items.length) return null
  if (items.length === 1) return { title: t().notifyOne(items[0]!.bot), body: `${items[0]!.number} ${items[0]!.title}` }
  const bots = [...new Set(items.map((item) => item.bot))]
  return { title: t().notifyMany(items.length), body: bots.join(', ') }
}

/** What a read changed, without the time it was made: a panel hears of a change, not of every read. */
const fingerprint = (board: Board) =>
  JSON.stringify([board.items, board.failures, board.snoozedHere, board.chats, board.groups])

/** Shows this plugin's panel: no host method does, so the CLI opens it by the key Orca gave the plugin. */
async function openPanel(runner: Runner): Promise<void> {
  const { plugins } = await cli<{ plugins?: { pluginKey?: unknown }[] }>(runner, ['plugin', 'list'])
  const key = plugins?.map((plugin) => plugin.pluginKey).find((k) => typeof k === 'string' && k.endsWith('.bot-inbox'))
  if (typeof key === 'string') await runner(['plugin', 'open', key, '--panel', 'bot-inbox', '--json'])
}

const POLL_MS = 45_000
/** An agent's status moves in bursts: one read once the burst settles. */
const SETTLE_MS = 3_000
const FRESH_MS = 15_000
const SNOOZES_KEY = 'snoozes'
const ANSWERS_KEY = 'answers'
const STATUS_ITEM = 'needs-you'

export default function activate(orca: OrcaWorkerApi): void {
  let latest: Board | null = null
  // as the CLI read it: a snooze removed must not keep the date it put on the item
  let latestRead: Board | null = null
  let shown = ''
  let known: Map<number, string> | null = null
  // two panels, the timer, or a timed-out request retried, share the read already running
  let inFlight: Promise<Board> | null = null
  // as the last read found them: where a group's room opens is never sent to the panel
  let groups: StoredGroup[] = []

  async function answered(): Promise<Answered> {
    const stored = await orca.storage.get(ANSWERS_KEY).catch(() => null)
    return stored && typeof stored === 'object' && !Array.isArray(stored) ? (stored as Answered) : {}
  }

  async function snoozes(): Promise<Snoozes> {
    const stored = await orca.storage.get(SNOOZES_KEY).catch(() => null)
    return stored && typeof stored === 'object' && !Array.isArray(stored) ? (stored as Snoozes) : {}
  }

  /** Applies the snoozes, updates the count, notifies what is new, and tells the panels of a change. */
  async function publish(raw: Board): Promise<Board> {
    const now = Date.now()
    latestRead = raw
    const board = withAnswers(withSnoozes(raw, await snoozes(), now), await answered())
    latest = board
    const waiting = waitingOnYou(board, now)
    const unread = board.failures.map((failure) => failure.bot)
    await orca.host
      .call('statusBar.update', { id: STATUS_ITEM, ...attentionLine(waiting, unread) })
      .catch(() => undefined)
    const note = notificationOf(arrivals(known, waiting))
    known = nextKnown(known, waiting, unread)
    if (note) await orca.host.call('notifications.show', note).catch(() => undefined)
    const print = fingerprint(board)
    if (print !== shown) {
      shown = print
      orca.panels.post('board.changed', board)
    }
    return board
  }

  function read(): Promise<Board> {
    // a read of the groups that fails keeps the last ones, so a moment's lock does not clear the filter
    inFlight ??= loadBoard(orcaCli, botAvatars, () =>
      storedGroups().then(
        (found) => (groups = found),
        () => groups
      )
    )
      .then(publish)
      .finally(() => {
        inFlight = null
      })
    return inFlight
  }

  // which server an item or chat lives on comes from the last read: a worker started fresh reads first
  const where = async (key: Parameters<typeof environmentOf>[1]) =>
    environmentOf(latestRead ?? (await read().catch(() => null)), key)

  const log = (error: unknown) => {
    const reason = error instanceof Error ? error.message : String(error)
    orca.log(`read failed: ${reason}`)
    void orca.host.call('statusBar.update', { id: STATUS_ITEM, ...failedLine(reason) }).catch(() => undefined)
  }
  // the Language setting picks the strings the worker writes (deadlines, status bar, notifications,
  // answers to bots): read it before the first read, and read the bots again when it changes
  const applyLanguage = async () =>
    setLanguage(resolveLanguage(await orca.settings.get('language').catch(() => undefined)))
  void applyLanguage()
    .then(() => read())
    .catch(log)
  orca.settings.onDidChange(() => {
    void applyLanguage()
      .then(() => read())
      .catch(log)
  })
  setInterval(() => void read().catch(log), POLL_MS)
  let settle: ReturnType<typeof setTimeout> | undefined
  orca.events.on('agent.status.changed', () => {
    clearTimeout(settle)
    settle = setTimeout(() => void read().catch(log), SETTLE_MS)
  })

  orca.commands.register('bot-inbox.open', () => openPanel(orcaCli))
  orca.panels.handle('board.load', () => (latest && Date.now() - latest.loadedAt < FRESH_MS ? latest : read()))
  orca.panels.handle('item.answer', async ({ number, answers, bot }) => {
    const sent = await answered()
    const result = await answerItem(
      orcaCli,
      number,
      answers,
      sent[String(number)]?.question ?? null,
      await where({ bot, number })
    )
    if (result.sent && result.question) {
      // only what still matches an open question is kept, so the store never grows
      const open = new Map((latestRead?.items ?? []).map((item) => [String(item.number), item.questionId]))
      const kept = Object.fromEntries(Object.entries(sent).filter(([key, entry]) => open.get(key) === entry.question))
      kept[String(number)] = { question: result.question, at: Date.now() }
      await orca.storage.set(ANSWERS_KEY, kept)
      if (latestRead) await publish(latestRead)
    }
    // the bot picks it up within seconds: read again soon so the card leaves Needs you
    if (result.sent) setTimeout(() => void read().catch(log), SETTLE_MS)
    return result
  })
  orca.panels.handle('item.snooze', async ({ number, until }) => {
    const now = Date.now()
    // ended snoozes are dropped as the next one is written, so the store never grows
    const kept = Object.fromEntries(Object.entries(await snoozes()).filter(([, end]) => end > now))
    if (until === null || until <= now) {
      delete kept[String(number)]
      // brought back by hand, it is no news: only a snooze reaching its day notifies
      known?.set(number, latestRead?.items.find((item) => item.number === number)?.bot ?? '')
    } else kept[String(number)] = until
    await orca.storage.set(SNOOZES_KEY, kept)
    return latestRead ? publish(latestRead) : read()
  })
  orca.panels.handle('item.show', async ({ number, bot }) => showItem(orcaCli, number, await where({ bot, number })))
  orca.panels.handle('item.open', async ({ number, botId, bot }) => {
    const board = latestRead ?? (await read().catch(() => null))
    const result = await openItemInHome(board, { number, botId, bot })
    if (result.opened) setTimeout(() => void read().catch(log), SETTLE_MS)
    return result
  })
  orca.panels.handle('chat.open', async ({ chatId, bot }) => {
    const result = await openChat(
      orcaCli,
      (workspaceId) => orca.host.call('workspace.open', { workspaceId }),
      chatId,
      bot,
      groups,
      await where({ bot, chatId: chatId ?? undefined }),
      async () => (await orca.host.call('workspace.list', undefined)).workspaces
    )
    if (result.opened) setTimeout(() => void read().catch(log), SETTLE_MS)
    return result
  })
  orca.panels.handle('item.focus', (request) => {
    orca.panels.post('item.focus', { number: request.number, open: request.open ?? [], unfold: request.unfold })
    return { posted: true }
  })
}
