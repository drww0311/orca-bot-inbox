// Pure logic shared by the worker (reading the CLI's JSON) and the panel (grouping and sorting).
import type { BotItem, ChatActivity, Deadline, ItemChat, ItemLink, ItemStatus, LinkedPr } from './protocol'
import { language, t, type RelativeDay } from './i18n.ts'

/** The open statuses, in the order the panel shows their groups. */
export const STATUSES: readonly ItemStatus[] = ['needs_you', 'in_progress', 'waiting', 'planned']

/** Display group keys for non-snoozed items, with Updates as its own section between Needs you and In progress. */
export type GroupStatus = ItemStatus | 'updates'

export const GROUP_ORDER: readonly GroupStatus[] = ['needs_you', 'updates', 'in_progress', 'waiting', 'planned']

const OPEN = new Set<string>(STATUSES)

/** Set aside and not back yet: out of what waits on you until its day comes. */
export const isSnoozed = (item: Pick<BotItem, 'snoozedUntil'>, now: number) =>
  item.snoozedUntil !== null && item.snoozedUntil > now

const MONTH_NAMES = [
  'janvier',
  'février|fevrier',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août|aout',
  'septembre',
  'octobre',
  'novembre',
  'décembre|decembre'
]
const MONTHS = MONTH_NAMES.join('|')
const ENGLISH_MONTH_NAMES = [
  'january|jan',
  'february|feb',
  'march|mar',
  'april|apr',
  'may',
  'june|jun',
  'july|jul',
  'august|aug',
  'september|sept|sep',
  'october|oct',
  'november|nov',
  'december|dec'
]
const ENGLISH_MONTHS = ENGLISH_MONTH_NAMES.join('|')
const ORDINAL = '(?:st|nd|rd|th)?'

/** The day each relative word names, French or English: bots write either, whatever the panel speaks. */
const RELATIVE_WORDS = new Map<string, RelativeDay>([
  ["aujourd'hui", 'today'],
  ['ce soir', 'tonight'],
  ['demain', 'tomorrow'],
  ['today', 'today'],
  ['tonight', 'tonight'],
  ['tomorrow', 'tomorrow'],
  ...['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'].map(
    (day, index) => [day, index as RelativeDay] as const
  ),
  ...['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].map(
    (day, index) => [day, index as RelativeDay] as const
  )
])
/** Japanese relative day expressions, matched without space boundaries. */
const JAPANESE_RELATIVE_WORDS = new Map<string, RelativeDay>([
  ['今日', 'today'],
  ['今夜', 'tonight'],
  ['今晩', 'tonight'],
  ['明日', 'tomorrow'],
  ...['日曜日', '月曜日', '火曜日', '水曜日', '木曜日', '金曜日', '土曜日'].map(
    (day, index) => [day, index as RelativeDay] as const
  )
])
const JAPANESE_WORDS = [...JAPANESE_RELATIVE_WORDS.keys()].join('|')
/** Words that set a deadline on their own, whatever date follows or not. */
const DEADLINE_WORDS = ['échéance', 'echeance', 'deadline', 'due', ...RELATIVE_WORDS.keys()].join('|')
/** What turns a date already past or today into a deadline rather than an event ("l'incident du 25/11"). */
const DEADLINE_CUE = /(?:avant|au plus tard|d'ici|pour|échéance|echeance|deadline)(?:\s+(?:le|au|du))?\s*$/iu
/** The same in English ("before Dec 1", "due by the 20/11"), as whole words: "nearby 25/11" is no cue. */
const ENGLISH_CUE = /(?<![\p{L}])(?:by|before|due|no later than|until|deadline)(?:\s+(?:on|the))?\s*$/iu
/** Japanese deadline cues before ("期限: 11月20日") or after ("11月20日まで") a date. */
const JAPANESE_BEFORE_CUE = /(?:期限|締切|締め切り)(?:は|[:：])?\s*$/u
const JAPANESE_AFTER_CUE = /^\s*(?:まで(?:に)?|期限|締切|締め切り)/u

/**
 * `27/11`, `02/12/2026`, `2026-12-01`, `1er décembre`, `Dec 1`, `December 1st`, `1 Dec`,
 * `2026年12月1日`, `12月1日`, or a deadline word; never a version (`3.4.1`) or a ratio beyond a
 * day and month (`2/13`). A numeric slash date is always day first: `12/01` is the 12th of January,
 * never December the 1st.
 */
const DATE_PATTERN = new RegExp(
  [
    String.raw`(?<!\d)(?<d>0?[1-9]|[12]\d|3[01])/(?<m>0?[1-9]|1[0-2])(?:/(?<y>\d{2,4}))?(?![\d/])`,
    String.raw`(?<!\d)(?<iy>\d{4})-(?<im>\d{2})-(?<id>\d{2})(?!\d)`,
    String.raw`(?<!\d)(?:(?<jy>\d{4})年)?(?<jm>0?[1-9]|1[0-2])月(?<jd>0?[1-9]|[12]\d|3[01])日`,
    String.raw`(?<!\d)(?<nd>\d{1,2})(?:er)?\s+(?<nm>${MONTHS})(?![\p{L}])`,
    String.raw`(?<![\p{L}])(?<em>${ENGLISH_MONTHS})\.?\s+(?<ed>\d{1,2})${ORDINAL}(?![\d\p{L}])(?:,?\s+(?<ey>\d{4})(?!\d))?`,
    String.raw`(?<!\d)(?<fd>\d{1,2})${ORDINAL}\s+(?:of\s+)?(?<fm>${ENGLISH_MONTHS})(?![\p{L}])`,
    String.raw`(?<![\p{L}])(?<word>${DEADLINE_WORDS})(?![\p{L}])`,
    String.raw`(?<jword>${JAPANESE_WORDS})`
  ].join('|'),
  'giu'
)

const monthOf = (months: readonly string[], name: string) =>
  months.findIndex((names) => names.split('|').includes(name.toLowerCase())) + 1

const DAY_MS = 86_400_000

/** The calendar day a date token names; a year left out is this year's, or next year's when that is half a year past. */
function dayOf(groups: Record<string, string | undefined>, now: number): number | null {
  const today = new Date(now)
  let day: number, month: number, year: number | null
  if (groups.d) [day, month, year] = [Number(groups.d), Number(groups.m), groups.y ? Number(groups.y) : null]
  else if (groups.iy) [day, month, year] = [Number(groups.id), Number(groups.im), Number(groups.iy)]
  else if (groups.jm) [day, month, year] = [Number(groups.jd), Number(groups.jm), groups.jy ? Number(groups.jy) : null]
  else if (groups.nd) [day, month, year] = [Number(groups.nd), monthOf(MONTH_NAMES, groups.nm!), null]
  else if (groups.ed)
    [day, month, year] = [
      Number(groups.ed),
      monthOf(ENGLISH_MONTH_NAMES, groups.em!),
      groups.ey ? Number(groups.ey) : null
    ]
  else if (groups.fd) [day, month, year] = [Number(groups.fd), monthOf(ENGLISH_MONTH_NAMES, groups.fm!), null]
  else return null
  if (day < 1 || day > 31) return null
  if (year !== null && year < 100) year += 2000
  let at = new Date(year ?? today.getFullYear(), month - 1, day).getTime()
  if (year === null && at < now - 180 * DAY_MS) at = new Date(today.getFullYear() + 1, month - 1, day).getTime()
  return at
}

/** The day a relative word names: today, tomorrow, or a weekday's next occurrence. */
function relativeDay(day: RelativeDay, startOfToday: number): number {
  if (day === 'today' || day === 'tonight') return startOfToday
  if (day === 'tomorrow') return startOfToday + DAY_MS
  return startOfToday + ((day - new Date(startOfToday).getDay() + 7) % 7) * DAY_MS
}

/** Relative words only mean something near the day they were written: "demain" in a three-week-old card is long gone. */
const RELATIVE_FOR_MS = 2 * DAY_MS

/**
 * The first deadline the texts name. A date counts when it is still to come, or when a word such as
 * "avant" or "échéance" announces it, and is overdue when so announced and already past; a date
 * today or past with no such word is an event ("l'incident du 25/11") and is left out. A relative
 * word ("demain", "vendredi") counts only on a card raised in the last two days.
 */
export function deadlineOf(now: number, createdAt: number, ...texts: (string | null)[]): Deadline | null {
  const startOfToday = new Date(new Date(now).toDateString()).getTime()
  for (const text of texts) {
    if (text === null) continue
    for (const found of text.matchAll(DATE_PATTERN)) {
      const groups = found.groups ?? {}
      if (groups.word || groups.jword) {
        const day = groups.word
          ? RELATIVE_WORDS.get(groups.word.toLowerCase())
          : JAPANESE_RELATIVE_WORDS.get(groups.jword!)
        // "échéance" with no day says a deadline exists somewhere, not when: a chip could only say "Échéance"
        if (day === undefined || now - createdAt > RELATIVE_FOR_MS) continue
        return { label: t().relativeDay(day), at: relativeDay(day, startOfToday), overdue: false }
      }
      const at = dayOf(groups, now)
      if (at === null) continue
      const before = text.slice(Math.max(0, found.index! - 30), found.index)
      const after = text.slice(found.index! + found[0].length, found.index! + found[0].length + 12)
      const cued =
        DEADLINE_CUE.test(before) ||
        ENGLISH_CUE.test(before) ||
        JAPANESE_BEFORE_CUE.test(before) ||
        JAPANESE_AFTER_CUE.test(after)
      if (at >= startOfToday + DAY_MS) return { label: t().deadlineOn(found[0], at), at, overdue: false }
      if (cued)
        return at < startOfToday
          ? { label: t().overdueSince(found[0], at), at, overdue: true }
          : { label: t().dueToday, at, overdue: false }
    }
  }
  return null
}

/** The label of `deadlineOf` for a card raised now. */
export function dateMention(now: number, ...texts: (string | null)[]): string | null {
  return deadlineOf(now, now, ...texts)?.label ?? null
}

/** A word that reads as a name: capitalised (`Kinkslap`, `CRM`) or a slug (`youinv-web`, `v2`). */

type RawDecision = { question?: unknown; replies?: { label?: unknown; recommended?: unknown }[] }

/** One question with a recommended reply: the row can offer it; several questions need the detail. */
function quickReplyOf(raw: RawItem['question']): BotItem['quickReply'] {
  const decisions = Array.isArray(raw?.decisions) ? (raw!.decisions as RawDecision[]) : []
  if (decisions.length !== 1) return null
  const question = text(decisions[0]!.question)
  const recommended = (decisions[0]!.replies ?? []).find((reply) => reply?.recommended === true)
  const label = text(recommended?.label)
  return question && label ? { question, label } : null
}
type RawItem = {
  number?: unknown
  status?: unknown
  title?: unknown
  owner?: { botId?: unknown } | null
  createdAt?: unknown
  question?: { eventId?: unknown; text?: unknown; gist?: unknown; decisions?: unknown } | null
  wait?: { text?: unknown } | null
  chat?: { id?: unknown; kind?: unknown; title?: unknown } | null
  links?: unknown
  snoozedUntil?: unknown
}

type RawLink = {
  kind?: unknown
  ref?: unknown
  state?: unknown
  pr?: { url?: unknown; title?: unknown; state?: unknown; checks?: unknown } | null
}

const PR_REF = /^([\w.-]+\/[\w.-]+)#(\d+)$/
const PR_STATES = new Set(['open', 'draft', 'merged', 'closed'])
const CHECKS = new Set(['success', 'failure', 'pending'])

/** The item's pull request links, each with the state Orca cached for it, once per pull request. */
export function linkedPrs(links: unknown): LinkedPr[] {
  if (!Array.isArray(links)) return []
  const seen = new Set<string>()
  return (links as RawLink[]).flatMap((link) => {
    const match = link?.kind === 'pr' && typeof link.ref === 'string' ? PR_REF.exec(link.ref) : null
    if (!match || seen.has(link.ref as string)) return []
    seen.add(link.ref as string)
    const [, repo, number] = match as unknown as [string, string, string]
    const pr = link.pr ?? null
    const url =
      typeof pr?.url === 'string' && pr.url.startsWith('https://')
        ? pr.url
        : `https://github.com/${repo}/pull/${number}`
    return [
      {
        repo,
        number: Number(number),
        url,
        title: text(pr?.title),
        state: typeof pr?.state === 'string' && PR_STATES.has(pr.state) ? (pr.state as LinkedPr['state']) : null,
        checks: typeof pr?.checks === 'string' && CHECKS.has(pr.checks) ? (pr.checks as LinkedPr['checks']) : null
      }
    ]
  })
}

const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null)

/** Normalizes a chat ID across `chat:` / `orca_session_id:` prefixes so item chats match `worktree ps`. */
export function normalizeChatId(id: string): string {
  return id
    .trim()
    .replace(/^chat:/, '')
    .replace(/^orca_session_id:/, '')
}

/** Keeps the item's links (`kind`, `ref`, `state`), notably `dispatch` links for live worker detection. */
export function itemLinks(links: unknown): ItemLink[] {
  if (!Array.isArray(links)) return []
  return (links as RawLink[]).flatMap((link) => {
    const kind = text(link?.kind)
    if (!kind) return []
    return [{ kind, ref: text(link.ref), state: text(link.state) }]
  })
}

function itemChatOf(raw: RawItem['chat']): ItemChat | null {
  const id = text(raw?.id)
  if (!id) return null
  return { id, kind: text(raw?.kind), title: text(raw?.title) }
}

/** True when at least one linked worker dispatch is actively working. */
export function hasWorkingDispatch(item: Pick<BotItem, 'links'>): boolean {
  return item.links.some((link) => link.kind === 'dispatch' && link.state === 'working')
}

/** Looks up the item's chat runtime state from `worktree ps`, or null when unavailable/absent. */
export function chatActivityOf(
  item: Pick<BotItem, 'chatId' | 'chat'>,
  chats: Readonly<Record<string, ChatActivity>> | null | undefined
): ChatActivity | null {
  if (!chats) return null
  const id = item.chat?.id ?? item.chatId
  if (!id) return null
  return chats[normalizeChatId(id)] ?? chats[id] ?? null
}

/** Orca-native unread: unread flag is true while the chat is not actively working (excludes working noise). */
export function isChatUnread(activity: Pick<ChatActivity, 'state' | 'unread'> | null | undefined): boolean {
  return activity?.unread === true && activity.state !== 'working'
}

/** True when the item's linked chat has Orca-native unread activity. */
export function isItemChatUnread(
  item: Pick<BotItem, 'chatId' | 'chat'>,
  chats: Readonly<Record<string, ChatActivity>> | null | undefined
): boolean {
  return isChatUnread(chatActivityOf(item, chats))
}

/** True when the item is not snoozed and its linked chat has Orca-native unread activity. */
export function isItemUnread(
  item: Pick<BotItem, 'chatId' | 'chat' | 'snoozedUntil'>,
  now: number,
  chats: Readonly<Record<string, ChatActivity>> | null | undefined
): boolean {
  return !isSnoozed(item, now) && isItemChatUnread(item, chats)
}

/** True when the bot has at least one non-snoozed open item whose linked chat is unread. */
export function botHasUnread(
  bot: string,
  items: readonly Pick<BotItem, 'bot' | 'chatId' | 'chat' | 'snoozedUntil'>[],
  now: number,
  chats: Readonly<Record<string, ChatActivity>> | null | undefined
): boolean {
  if (!chats) return false
  return items.some((item) => item.bot === bot && isItemUnread(item, now, chats))
}

/**
 * Immediate (0s) check for a stopped `in_progress` item awaiting owner confirmation:
 * - status is `in_progress` and not snoozed
 * - zero linked `dispatch` entries in `working` state
 * - linked chat is not `working` in `worktree ps` (`done`, `idle`, or absent)
 * Returns false when `chats` is null (`worktree ps` failed), falling back to standard `in_progress`.
 */
export function isConfirmWaiting(
  item: BotItem,
  now: number,
  chats: Readonly<Record<string, ChatActivity>> | null | undefined
): boolean {
  if (!chats) return false
  if (item.status !== 'in_progress' || isSnoozed(item, now)) return false
  if (hasWorkingDispatch(item)) return false
  const activity = chatActivityOf(item, chats)
  return activity?.state !== 'working'
}

/** True when an item belongs in the `needs_you` attention bucket (either direct `needs_you` or confirm-waiting). */
export function needsAttention(
  item: BotItem,
  now: number,
  chats: Readonly<Record<string, ChatActivity>> | null | undefined = null
): boolean {
  return !isSnoozed(item, now) && (item.status === 'needs_you' || isConfirmWaiting(item, now, chats))
}

/** True when the bot attached one or more structured decisions (`question.decisions`). */
function hasDecisionsOf(raw: RawItem['question']): boolean {
  if (!Array.isArray(raw?.decisions)) return false
  return (raw.decisions as RawDecision[]).some((decision) => text(decision?.question) !== null)
}

/** What the bot asks: its decisions' own questions, else the gist, else the first line of the text. */
function questionOf(raw: RawItem['question']): string | null {
  if (!raw) return null
  const decisions = Array.isArray(raw.decisions)
    ? (raw.decisions as RawDecision[]).map((decision) => text(decision.question)).filter((q) => q !== null)
    : []
  if (decisions.length) return decisions.join(' · ')
  return text(raw.gist) ?? text(raw.text)?.split('\n')[0] ?? null
}

/** One row of `orca bot item list --json`, or null when it is closed or not an item. */
export function toBotItem(bot: string, raw: RawItem, now = Date.now()): BotItem | null {
  const status = raw.status
  const title = text(raw.title)
  if (typeof status !== 'string' || !OPEN.has(status) || typeof raw.number !== 'number' || !title) return null
  const question = questionOf(raw.question)
  const hasDecisions = hasDecisionsOf(raw.question)
  const waitsOn = status === 'waiting' ? text(raw.wait?.text) : null
  const createdAt = typeof raw.createdAt === 'number' ? raw.createdAt : now
  const chat = itemChatOf(raw.chat)
  const ownerBotId = text(raw.owner?.botId)
  return {
    bot,
    ...(ownerBotId ? { botId: ownerBotId } : {}),
    number: raw.number,
    status: status as ItemStatus,
    title,
    question,
    hasDecisions,
    questionId: typeof raw.question?.eventId === 'string' ? raw.question.eventId : null,
    answeredAt: null,
    quickReply: status === 'needs_you' ? quickReplyOf(raw.question) : null,
    waitsOn,
    createdAt,
    chatId: chat?.id ?? null,
    chat,
    links: itemLinks(raw.links),
    groupId: null,
    deadline: deadlineOf(now, createdAt, title, question, waitsOn),
    prs: linkedPrs(raw.links),
    snoozedUntil: typeof raw.snoozedUntil === 'number' && raw.snoozedUntil > now ? raw.snoozedUntil : null
  }
}

/**
 * Items with a deadline first, the nearest first, an "échéance" that names no day after every
 * dated one; then the oldest. The number breaks a tie so the order never flickers.
 */
export function compareItems(a: BotItem, b: BotItem): number {
  if (!a.deadline !== !b.deadline) return a.deadline ? -1 : 1
  if (a.deadline && b.deadline) {
    const gap = (a.deadline.at ?? Number.MAX_SAFE_INTEGER) - (b.deadline.at ?? Number.MAX_SAFE_INTEGER)
    if (gap) return gap
  }
  return a.createdAt - b.createdAt || a.number - b.number
}

/** The bots whose items to show: one bot, a group's members, or every bot with null. */
export type Filters = { bots: readonly string[] | null }

export function applyFilters(items: readonly BotItem[], filters: Filters): BotItem[] {
  return items.filter((item) => filters.bots === null || filters.bots.includes(item.bot))
}

export type Group = { status: GroupStatus; label: string; items: BotItem[] }

/** True when a non-snoozed `needs_you` item has no structured decisions (report/update rather than a question). */
export function isUpdateReport(
  item: Pick<BotItem, 'status' | 'hasDecisions' | 'snoozedUntil'>,
  now = Date.now()
): boolean {
  return !isSnoozed(item, now) && item.status === 'needs_you' && !item.hasDecisions
}

/** The display group an item currently belongs to. */
export function groupOf(
  item: BotItem,
  now = Date.now(),
  chats: Readonly<Record<string, ChatActivity>> | null | undefined = null
): GroupStatus | 'snoozed' {
  if (isSnoozed(item, now)) return 'snoozed'
  if (item.status === 'needs_you') return item.hasDecisions ? 'needs_you' : 'updates'
  if (isConfirmWaiting(item, now, chats)) return 'updates'
  return item.status
}

/**
 * Non-empty groups in their fixed order, each sorted by `compareItems`:
 * - `needs_you`: only `needs_you` items with one or more structured decisions
 * - `updates`: decision-less `needs_you` items first, followed by confirm-waiting `in_progress` items
 * - `in_progress`: actively working `in_progress` items only
 * - `waiting`, `planned`: unchanged
 */
export function groupItems(
  items: readonly BotItem[],
  now = Date.now(),
  chats: Readonly<Record<string, ChatActivity>> | null = null
): Group[] {
  return GROUP_ORDER.map((status) => {
    let grouped: BotItem[]
    if (status === 'needs_you') {
      grouped = items.filter((item) => item.status === 'needs_you' && item.hasDecisions).sort(compareItems)
    } else if (status === 'updates') {
      const reports = items.filter((item) => item.status === 'needs_you' && !item.hasDecisions).sort(compareItems)
      const confirm = items.filter((item) => isConfirmWaiting(item, now, chats)).sort(compareItems)
      grouped = [...reports, ...confirm]
    } else if (status === 'in_progress') {
      grouped = items
        .filter((item) => item.status === 'in_progress' && !isConfirmWaiting(item, now, chats))
        .sort(compareItems)
    } else {
      grouped = items.filter((item) => item.status === status).sort(compareItems)
    }
    return {
      status,
      label: status === 'updates' ? t().updatesGroup : t().status[status],
      items: grouped
    }
  }).filter((group) => group.items.length > 0)
}

export function needsYou(
  items: readonly BotItem[],
  now = Date.now(),
  chats: Readonly<Record<string, ChatActivity>> | null = null
): { count: number; oldestAt: number | null } {
  const waiting = items.filter((item) => item.status === 'needs_you' || isConfirmWaiting(item, now, chats))
  const oldestAt = waiting.length ? Math.min(...waiting.map((item) => item.createdAt)) : null
  return { count: waiting.length, oldestAt }
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** A short age: "5m", "3h", "12d" in English, "5 min", "3 h", "12 j" in French. */
export function ageLabel(since: number, now: number): string {
  const elapsed = Math.max(0, now - since)
  if (elapsed < HOUR) return t().age(Math.max(1, Math.floor(elapsed / MINUTE)), 'minute')
  if (elapsed < DAY) return t().age(Math.floor(elapsed / HOUR), 'hour')
  return t().age(Math.floor(elapsed / DAY), 'day')
}

/** Cuts at a word before `max` characters, so a long question stays a glance, not a paragraph. */
export function shorten(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  if (flat.length <= max) return flat
  const cut = flat.slice(0, max - 1)
  const space = cut.lastIndexOf(' ')
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:·-]+$/, '')}…`
}

/** A row's age: short while recent, then the day it was raised, since "45 j" reads worse than a date. */
export function whenLabel(since: number, now: number): string {
  if (now - since < 7 * DAY) return ageLabel(since, now)
  return t().shortDate(since)
}

/** Distinct values for a filter, in the alphabetical order of the language in use. */
export function choices(values: readonly (string | null)[]): string[] {
  return [...new Set(values.filter((value): value is string => value !== null))].sort((a, b) =>
    a.localeCompare(b, language())
  )
}
