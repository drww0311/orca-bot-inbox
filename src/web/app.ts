// The panel: a header that says what waits on you, a strip of bot tiles to filter by, then the
// items grouped by status in Orca's native Home style. Activating a row delegates to `itemOpener`
// (defaulting to Orca's native Home item detail via deep link).
import { html, useEffect, useMemo, useRef, useState } from '../vendor/preact.mjs'
import { whenLabel } from '../items'
import { t } from '../i18n'
import type { Board, BotItem, FocusRequest, ItemDetail, LinkedPr } from '../protocol'
import { plainText } from '../detail'
import { createItemOpener, DEFAULT_ITEM_OPEN_MODE, type ItemOpenTarget } from './item-opener'
import { parseInline, parseMarkdown, type Inline } from './markdown'
import {
  askOf,
  buildView,
  DEFAULT_OPEN,
  groupOf,
  isConfirmWaiting,
  isItemUnread,
  isSnoozed,
  moreLabel,
  prSummary,
  snoozeChoices,
  type BotChip,
  type Choices,
  type GroupChip,
  type GroupKey,
  type GroupView
} from './view'

const REFRESH_EVERY_MS = 3 * 60_000
/** The replies a question lists before it points to the chat for the rest. */
const MAX_REPLIES = 5
/** The replies a question shows, the recommended first, as Orca orders them; the others keep the bot's order. */
function shownReplies<Reply extends { recommended: boolean }>(replies: Reply[]): Reply[] {
  return [...replies.filter((reply) => reply.recommended), ...replies.filter((reply) => !reply.recommended)].slice(
    0,
    MAX_REPLIES
  )
}
/** How long a reply sent from a row can still be taken back. */
const UNDO_MS = 4_000
const FIRST_READ_RETRIES = 3
const RETRY_AFTER_MS = 3_000

const PATHS = {
  refresh: [
    'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8',
    'M21 3v5h-5',
    'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16',
    'M8 16H3v5'
  ],
  chevron: ['m9 18 6-6-6-6'],
  keyboard: [
    'M10 8h.01',
    'M12 12h.01',
    'M14 8h.01',
    'M16 12h.01',
    'M18 8h.01',
    'M6 8h.01',
    'M7 16h10',
    'M8 12h.01',
    'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z'
  ],
  clock: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M12 7v5l3 2'],
  check: ['M20 6 9 17l-5-5'],
  star: [
    'M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z'
  ],
  pr: [
    'M21 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
    'M9 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
    'M13 6h3a2 2 0 0 1 2 2v7',
    'M6 9v12'
  ],
  prDraft: [
    'M21 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
    'M9 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
    'M18 6V5',
    'M18 11v-1',
    'M6 9v12'
  ],
  prMerged: ['M21 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z', 'M9 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z', 'M6 21V9a9 9 0 0 0 9 9'],
  prClosed: [
    'M21 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
    'M9 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
    'M6 9v12',
    'm21 3-6 6',
    'm21 9-6-6',
    'M18 11.5V15'
  ],
  cross: ['M18 6 6 18', 'm6 6 12 12'],
  chat: [
    'M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z'
  ],
  external: ['M15 3h6v6', 'M10 14 21 3', 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6']
} as const

function Icon({ name, size = 14, spin = false }: { name: keyof typeof PATHS; size?: number; spin?: boolean }) {
  return html`<svg
    class=${`icon${spin ? ' spin' : ''}`}
    width=${size}
    height=${size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    ${PATHS[name].map((d) => html`<path d=${d} />`)}
  </svg>`
}

/** Orca Home status glyphs (10 px box, 2 px stroke): needs_you dot, updates hollow ring, in_progress right-half yellow, waiting bottom-half grey, planned dashed, snoozed clock. */
function StatusRing({ status }: { status: GroupKey }) {
  if (status === 'snoozed')
    return html`<svg class="icon" width="11" height="11" viewBox="0 0 14 14" aria-hidden="true">
      <circle cx="7" cy="7" r="5.5" fill="none" stroke="var(--waiting)" stroke-width="1.6" />
      <path d="M7 4V7l2 1.2" fill="none" stroke="var(--waiting)" stroke-width="1.4" stroke-linecap="round" />
    </svg>`
  if (status === 'needs_you')
    return html`<svg class="icon" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <circle cx="5" cy="5" r="4.5" fill="var(--needs)" />
    </svg>`
  if (status === 'in_progress')
    return html`<svg
      class="icon"
      width="10"
      height="10"
      viewBox="0 0 24 24"
      fill="none"
      stroke="var(--progress)"
      stroke-width="4.4"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 4.6a7.4 7.4 0 0 1 0 14.8z" fill="var(--progress)" stroke="none" />
    </svg>`
  if (status === 'waiting')
    return html`<svg
      class="icon"
      width="10"
      height="10"
      viewBox="0 0 24 24"
      fill="none"
      stroke="var(--waiting)"
      stroke-width="4.4"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.5" />
      <path d="M4.6 12a7.4 7.4 0 0 0 14.8 0z" fill="var(--waiting)" stroke="none" />
    </svg>`
  const color = status === 'updates' ? 'var(--updates)' : 'var(--waiting)'
  return html`<svg
    class="icon"
    width="10"
    height="10"
    viewBox="0 0 24 24"
    fill="none"
    stroke=${color}
    stroke-width="4.4"
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="9.5" stroke-dasharray=${status === 'planned' ? '5 4' : 'none'} />
  </svg>`
}

function Avatar({
  name,
  src,
  size,
  round = false
}: {
  name: string
  src: string | null
  size: number
  round?: boolean
}) {
  const cls = round ? 'avatar round' : 'avatar'
  if (src)
    return html`<img
      class=${cls}
      src=${src}
      alt=""
      width=${size}
      height=${size}
      style=${`width:${size}px;height:${size}px`}
    />`
  const initials = name
    .split(/\s+/)
    .map((word) => word[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
  return html`<span class=${`${cls} fallback`} style=${`width:${size}px;height:${size}px`} aria-hidden="true"
    >${initials}</span
  >`
}

/**
 * Where a group's faces sit in a 28px slot, back to front: Orca's filled layout, made to sit beside
 * square bot pictures, turned upside down so three members read as a triangle under the count badge.
 */
const FACE_SPOTS: Record<1 | 2 | 3, { x: number; y: number; size: number }[]> = {
  1: [{ x: 2, y: 2, size: 24 }],
  2: [
    { x: 10, y: 10, size: 18 },
    { x: 0, y: 0, size: 18 }
  ],
  3: [
    { x: 12, y: 12, size: 16 },
    { x: 0, y: 12, size: 16 },
    { x: 6, y: 0, size: 16 }
  ]
}
const FACE_SLOT = 28
const FACE_GAP = 1.5

/**
 * A group's members as overlapping circles: up to three faces, past that two and a "+N". Each face
 * is cut clear where a later one overlaps it, so the gap reads on any background, hover included.
 */
function GroupFaces({ members, size }: { members: GroupChip['members']; size: number }) {
  const scale = size / FACE_SLOT
  // the first member sits in front of the second; a fourth and beyond fold into "+N"
  const [first, second, ...rest] = members
  const shown = second ? [second, first!, ...(rest.length > 1 ? [null] : rest)] : members
  const spots = FACE_SPOTS[Math.min(shown.length, 3) as 1 | 2 | 3].map((spot) => ({
    x: spot.x * scale,
    y: spot.y * scale,
    size: spot.size * scale
  }))
  return html`<span class="faces" style=${`width:${size}px;height:${size}px`} aria-hidden="true">
    ${shown.map((member, index) => {
      const spot = spots[index]!
      const cuts = spots.slice(index + 1).map((above) => {
        const cx = above.x + above.size / 2 - spot.x
        const cy = above.y + above.size / 2 - spot.y
        const r = above.size / 2 + FACE_GAP
        return `radial-gradient(circle at ${cx}px ${cy}px, transparent ${r}px, #000 ${r + 0.5}px)`
      })
      const mask = cuts.length ? `-webkit-mask-image:${cuts.join(',')};mask-image:${cuts.join(',')};` : ''
      const place = `left:${spot.x}px;top:${spot.y}px;width:${spot.size}px;height:${spot.size}px;${mask}`
      if (member === null)
        return html`<span class="face more" style=${`${place}font-size:${Math.round(spot.size * 0.5)}px`}
          >+${members.length - 2}</span
        >`
      return member.avatar
        ? html`<img class="face" src=${member.avatar} alt="" style=${place} />`
        : html`<span class="face more" style=${`${place}font-size:${Math.round(spot.size * 0.5)}px`}
            >${member.name.charAt(0).toUpperCase()}</span
          >`
    })}
  </span>`
}

/** The list's narrowing: one bot, one group, or neither for every bot. */
type Scope = Pick<Choices, 'bot' | 'group'>
const EVERY_BOT: Scope = { bot: null, group: null }

function BotStrip({
  bots,
  teams,
  current,
  onPick
}: {
  bots: BotChip[]
  teams: GroupChip[]
  current: Scope
  onPick: (scope: Scope) => void
}) {
  const strings = t().panel
  const count = (needsYou: number) =>
    needsYou ? html`<span class="count" aria-hidden="true">${needsYou}</span>` : null
  // the strip scrolls sideways: each edge that hides tiles fades, so the strip says it holds more
  const strip = useRef<HTMLDivElement>(null)
  const [hidden, setHidden] = useState({ start: false, end: false })
  const measure = () => {
    const el = strip.current
    if (!el) return
    const start = el.scrollLeft > 1
    const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 1
    setHidden((was) => (was.start === start && was.end === end ? was : { start, end }))
  }
  // each render may change a tile's width without resizing the strip: measure again after it
  useEffect(measure)
  useEffect(() => {
    const observer = new ResizeObserver(measure)
    if (strip.current) observer.observe(strip.current)
    return () => observer.disconnect()
  }, [])
  // a mouse wheel turns vertically: the strip takes it sideways until it reaches an end, then the
  // panel scrolls on
  const onWheel = (event: WheelEvent) => {
    const el = strip.current
    if (!el || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return
    const before = el.scrollLeft
    el.scrollLeft += event.deltaY
    if (el.scrollLeft !== before) event.preventDefault()
  }
  const fades = [hidden.start ? 'fade-start' : '', hidden.end ? 'fade-end' : ''].join(' ').trim()
  return html`<div
    ref=${strip}
    class=${`bots ${fades}`.trim()}
    role="group"
    aria-label=${strings.filterByBot}
    onScroll=${measure}
    onWheel=${onWheel}
  >
    <button
      class="bot all"
      aria-pressed=${current.bot === null && current.group === null}
      onClick=${() => onPick(EVERY_BOT)}
    >
      ${strings.all}
    </button>
    ${teams.map(
      (team) =>
        html`<button
          class="bot"
          aria-pressed=${current.group === team.id}
          title=${strings.groupTitle(
            team.name,
            team.members.map((member) => member.name),
            team.needsYou,
            team.open
          )}
          aria-label=${strings.groupLabel(
            team.name,
            team.members.map((member) => member.name),
            team.needsYou
          )}
          onClick=${() => onPick(current.group === team.id ? EVERY_BOT : { bot: null, group: team.id })}
        >
          <${GroupFaces} members=${team.members} size=${26} />
          ${count(team.needsYou)}
        </button>`
    )}
    ${teams.length && bots.length ? html`<span class="strip-divider" aria-hidden="true"></span>` : null}
    ${bots.map(
      (bot) =>
        html`<button
          class="bot"
          aria-pressed=${current.bot === bot.name}
          title=${strings.botTitle(bot.name, bot.needsYou, bot.open, bot.hasUnread)}
          aria-label=${strings.botLabel(bot.name, bot.needsYou, bot.hasUnread)}
          onClick=${() => onPick(current.bot === bot.name ? EVERY_BOT : { bot: bot.name, group: null })}
        >
          <span class="bot-avatar">
            <${Avatar} name=${bot.name} src=${bot.avatar} size=${26} />
            ${bot.hasUnread ? html`<span class="unread-dot" aria-hidden="true"></span>` : null}
          </span>
          ${count(bot.needsYou)}
        </button>`
    )}
  </div>`
}

type DetailState =
  { status: 'loading' } | { status: 'ready'; detail: ItemDetail } | { status: 'failed'; reason: string }

/** Past this many characters the description folds under "Details", so the decision stays on screen. */
const LONG_DESCRIPTION = 480
const HISTORY_SHOWN = 5

function InlineText({ parts }: { parts: Inline[] }) {
  return parts.map((part) =>
    part.kind === 'strong'
      ? html`<strong>${part.text}</strong>`
      : part.kind === 'em'
        ? html`<em>${part.text}</em>`
        : part.kind === 'code'
          ? html`<code>${part.text}</code>`
          : part.text
  )
}

function Markdown({ source }: { source: string }) {
  return html`<div class="md">
    ${parseMarkdown(source).map((block) => {
      switch (block.kind) {
        case 'heading':
          return html`<p class=${`md-h md-h${Math.min(block.level, 3)}`}><${InlineText} parts=${block.inline} /></p>`
        case 'paragraph':
          return html`<p><${InlineText} parts=${block.inline} /></p>`
        case 'quote':
          return html`<blockquote><${InlineText} parts=${block.inline} /></blockquote>`
        case 'code':
          return html`<pre><code>${block.text}</code></pre>`
        case 'rule':
          return html`<hr />`
        case 'list':
          return block.ordered
            ? html`<ol>
                ${block.items.map((parts) => html`<li><${InlineText} parts=${parts} /></li>`)}
              </ol>`
            : html`<ul>
                ${block.items.map((parts) => html`<li><${InlineText} parts=${parts} /></li>`)}
              </ul>`
      }
    })}
  </div>`
}

/** A fold with its label and a count, as the groups have: closed until the person opens it. */
function Fold({
  label,
  note,
  open,
  onToggle,
  children
}: {
  label: string
  note?: string
  open: boolean
  onToggle: () => void
  children: unknown
}) {
  return html`<section class="fold">
    <button class="fold-head" aria-expanded=${open} onClick=${onToggle}>
      <span class="chevron"><${Icon} name="chevron" size=${11} /></span>
      <span class="fold-label">${label}</span>
      ${note ? html`<span class="muted tabular">${note}</span>` : null}
    </button>
    ${open ? html`<div class="fold-body">${children}</div>` : null}
  </section>`
}

/** The pull requests a card lists before folding the rest behind a count. */
const PRS_SHOWN = 5
const PR_ICONS = { open: 'pr', draft: 'prDraft', merged: 'prMerged', closed: 'prClosed' } as const

/**
 * The pull requests linked to the item, as Orca lists an item's links: a state glyph, the title or
 * "PR #n", the repository named once when they share one, CI only where it can still change. What
 * needs a look comes first; past five, the rest folds behind a count. Each opens on GitHub.
 */
function PullRequests({ prs }: { prs: LinkedPr[] }) {
  const [all, setAll] = useState(false)
  if (!prs.length) return null
  const strings = t().panel
  const repos = new Set(prs.map((pr) => pr.repo))
  const oneRepo = repos.size === 1 ? prs[0]!.repo.split('/').pop()! : null
  const sorted = [...prs].sort((a, b) => prSummary(a).rank - prSummary(b).rank || a.number - b.number)
  const shown = all ? sorted : sorted.slice(0, PRS_SHOWN)
  return html`<section class="prs" aria-label=${strings.linkedPrs}>
    <p class="prs-head">${oneRepo ? strings.prsIn(oneRepo) : strings.prsHead}</p>
    ${shown.map((pr) => {
      const summary = prSummary(pr)
      const where = `${oneRepo ? '' : pr.repo}#${pr.number}`
      const stateLabel = pr.state ? t().pr[pr.state] : strings.prNotRead
      const ci = (pr.state === 'open' || pr.state === 'draft') && (pr.checks === 'success' || pr.checks === 'failure')
      return html`<button
        class="pr"
        title=${[stateLabel, pr.checks ? summary.label : null, pr.repo].filter(Boolean).join(' · ')}
        aria-label=${strings.openPr(`${pr.repo}#${pr.number}`, pr.state ? summary.label : null)}
        onClick=${() => void orca.shell?.openExternal(pr.url)}
      >
        <span class=${`pr-state ${pr.state ?? 'unread'}`}
          ><${Icon} name=${PR_ICONS[pr.state ?? 'open']} size=${14}
        /></span>
        <span class=${`pr-title clamp1${pr.title ? '' : ' muted'}`}>${pr.title ?? strings.prNumber(pr.number)}</span>
        <span class="muted tabular">${pr.title ? where : oneRepo ? '' : pr.repo}</span>
        ${ci ? html`<span class=${`pr-ci ${pr.checks}`}><${Icon} name=${pr.checks === 'success' ? 'check' : 'cross'} size=${12} /></span>` : html`<span></span>`}
      </button>`
    })}
    ${
      sorted.length > PRS_SHOWN
        ? html`<button class="link prs-more" aria-expanded=${all} onClick=${() => setAll(!all)}>
            ${all ? strings.showLess : strings.morePrs(sorted.length - PRS_SHOWN)}
          </button>`
        : null
    }
  </section>`
}

/**
 * Sets the item aside until a later morning, or brings it back; a snooze made in Orca is only
 * shown. A quiet action beside the answer, never its equal: its menu names each day and hour.
 */
function Snooze({
  item,
  local,
  onSnooze,
  compact = false
}: {
  item: BotItem
  local: boolean
  onSnooze: (until: number | null) => void
  /** An icon in the card's corner, its words in its tooltip; the menu opens towards the card. */
  compact?: boolean
}) {
  const [open, setOpen] = useState(false)
  const anchor = useRef<HTMLSpanElement | null>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const now = Date.now()
  const strings = t().panel
  const close = (refocus: boolean) => {
    setOpen(false)
    if (refocus) trigger.current?.focus()
  }
  useEffect(() => {
    if (!open) return
    anchor.current?.querySelector<HTMLButtonElement>('.menu button')?.focus()
    const outside = (event: PointerEvent) => {
      if (!anchor.current?.contains(event.target as Node)) close(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])
  if (isSnoozed(item, now) && compact) {
    const label = local
      ? strings.snoozedBringBack(dayLabel(item.snoozedUntil!))
      : strings.snoozedInOrca(dayLabel(item.snoozedUntil!))
    return local
      ? html`<button class="icon-button small on" onClick=${() => onSnooze(null)} title=${label} aria-label=${label}>
          <${Icon} name="clock" size=${14} />
        </button>`
      : html`<span class="icon-button small on static" title=${label} role="img" aria-label=${label}
          ><${Icon} name="clock" size=${14}
        /></span>`
  }
  if (isSnoozed(item, now))
    return local
      ? html`<button class="quiet" onClick=${() => onSnooze(null)}>
          <${Icon} name="clock" size=${13} />${strings.snoozedBringBack(dayLabel(item.snoozedUntil!))}
        </button>`
      : html`<span class="quiet static"
          ><${Icon} name="clock" size=${13} />${strings.snoozedInOrca(dayLabel(item.snoozedUntil!))}</span
        >`
  return html`<span
    class="menu-anchor"
    ref=${anchor}
    onKeyDown=${(event: KeyboardEvent) => {
      if (event.key === 'Escape' && open) {
        event.stopPropagation()
        close(true)
      }
    }}
    onFocusOut=${(event: FocusEvent) => {
      if (open && !anchor.current?.contains(event.relatedTarget as Node | null)) close(false)
    }}
  >
    <button
      class=${compact ? 'icon-button small' : 'quiet'}
      ref=${trigger}
      aria-expanded=${open}
      aria-controls=${`snooze-${item.number}`}
      aria-label=${compact ? strings.snooze : undefined}
      title=${compact ? strings.snooze : undefined}
      onClick=${() => setOpen(!open)}
    >
      <${Icon} name="clock" size=${compact ? 14 : 13} />${compact ? null : strings.snooze}
    </button>
    ${
      open
        ? html`<span
            class=${`menu${compact ? ' end' : ''}`}
            id=${`snooze-${item.number}`}
            aria-label=${strings.snoozeMenu}
          >
            ${snoozeChoices(now).map(
              (choice) =>
                html`<button
                  aria-label=${choice.name}
                  onClick=${() => {
                    setOpen(false)
                    onSnooze(choice.until)
                  }}
                >
                  <span>${choice.label[0]!.toUpperCase()}${choice.label.slice(1)}</span>
                  <span class="muted tabular">${choice.when}</span>
                </button>`
            )}
          </span>`
        : null
    }
  </span>`
}

/** The detail's first line after the bot's name: what the bot does with the card now. */
function waitLine(item: BotItem, confirmWaiting: boolean): string {
  const line = t().panel.waitLine
  if (confirmWaiting) return line.confirmWaiting
  if (item.status === 'needs_you') return item.hasDecisions ? line.needsYou : line.update
  if (item.status === 'waiting') return item.answeredAt ? line.answered : line.waiting
  if (item.status === 'in_progress') return line.working
  return line.planned
}

const dayLabel = (at: number) => t().dayLabel(at)

function Detail({
  item,
  confirmWaiting,
  room,
  state,
  openNote,
  quick,
  answers,
  onAnswer,
  onUndo,
  folds = []
}: {
  item: BotItem
  confirmWaiting: boolean
  /** The group whose room the item was raised in, by name. */
  room: string | null
  state: DetailState | undefined
  openNote: string | null
  /** The answer given from this panel, while it waits out its undo delay, leaves, or is refused. */
  quick: QuickState | undefined
  answers: Answer[] | undefined
  onAnswer: (answers: Answer[]) => void
  onUndo: () => void
  folds?: FocusRequest['open']
}) {
  const strings = t().panel
  const [explained, setExplained] = useState(false)
  // "Read more" only when three lines really cut the text, measured once it is drawn
  const clampRef = useRef<HTMLDivElement | null>(null)
  const [clipped, setClipped] = useState(false)
  useEffect(() => {
    const element = clampRef.current
    if (element && !explained) setClipped(element.scrollHeight > element.clientHeight + 1)
  })
  const [descriptionOpen, setDescriptionOpen] = useState<boolean | null>(folds.includes('detail') ? true : null)
  const [historyOpen, setHistoryOpen] = useState(folds.includes('history'))
  const [historyAll, setHistoryAll] = useState(false)
  const now = Date.now()
  const decisions = state?.status === 'ready' ? state.detail.decisions : []
  // the answer, once given, belongs to the panel: it leaves after the undo delay even if this card folds
  const given = quick !== undefined && typeof quick === 'string'
  const failed = quick !== undefined && typeof quick !== 'string' ? quick.error : null
  const canAnswer = item.status === 'needs_you' && decisions.length > 0 && !given
  // per question, the reply held for it, picked or typed; the rest stays open
  const [held, setHeld] = useState<Record<number, string>>(() =>
    Object.fromEntries(
      (answers ?? []).flatMap((answer) => {
        const at = decisions.findIndex((decision) => plainText(decision.question) === answer.question)
        return at >= 0 ? [[at, answer.reply]] : []
      })
    )
  )
  const [typed, setTyped] = useState<Record<number, string>>({})
  const [reopened, setReopened] = useState<number | null>(null)
  const replyAt = (index: number): string | undefined => {
    if (given && answers)
      return answers.find((answer) => answer.question === plainText(decisions[index]!.question))?.reply
    return held[index]
  }
  // one question at a time, as Orca steps them: the first without a reply, or the one reopened to change it
  const open = canAnswer ? (reopened ?? decisions.findIndex((_, index) => held[index] === undefined)) : -1
  const openIndex = open >= 0 ? open : null
  const answersOf = (replies: Record<number, string>): Answer[] =>
    decisions.flatMap((decision, index) =>
      replies[index] ? [{ question: plainText(decision.question), reply: replies[index]! }] : []
    )
  // after a pick the keyboard lands on what comes next: the next question, or Undo once all is answered
  const rootRef = useRef<HTMLDivElement | null>(null)
  const [focusNext, setFocusNext] = useState<'open' | 'undo' | null>(null)
  useEffect(() => {
    if (!focusNext) return
    const root = rootRef.current
    const target =
      focusNext === 'undo'
        ? root?.querySelector<HTMLElement>('.pending button')
        : (root?.querySelector<HTMLElement>('.ask-block.open .reply.chosen') ??
          root?.querySelector<HTMLElement>('.ask-block.open button.reply, .ask-block.open input'))
    target?.focus()
    setFocusNext(null)
  })
  function hold(index: number, reply: string): void {
    const next = { ...held, [index]: reply }
    setHeld(next)
    setTyped((all) => ({ ...all, [index]: '' }))
    setReopened(null)
    // the last open question answered: the whole answer leaves, with a few seconds to take it back
    if (decisions.every((_, at) => next[at] !== undefined)) {
      onAnswer(answersOf(next))
      setFocusNext('undo')
    } else setFocusNext('open')
  }
  function holdOwn(index: number): void {
    const words = typed[index]?.trim()
    const recommended = decisions[index]?.replies.find((reply) => reply.recommended)
    if (words) hold(index, words)
    else if (recommended) hold(index, plainText(recommended.label))
  }
  function change(index: number): void {
    if (quick === 'pending') onUndo()
    setReopened(index)
    setFocusNext('open')
  }
  function undo(): void {
    onUndo()
    // all answered, the last one reopens; sent early, the first left open does
    setReopened(decisions.every((_, index) => held[index] !== undefined) ? decisions.length - 1 : null)
    setFocusNext('open')
  }
  const ownInput = (index: number, label: string, placeholder: string, className = 'own inline') =>
    html`<input
      class=${className}
      data-own=${index}
      type="text"
      maxlength="1000"
      aria-label=${label}
      placeholder=${placeholder}
      value=${typed[index] ?? ''}
      onInput=${(event: Event) => {
        const value = (event.target as HTMLInputElement).value
        setTyped((all) => ({ ...all, [index]: value }))
      }}
      onKeyDown=${(event: KeyboardEvent) => {
        if (event.key !== 'Enter' || event.isComposing) return
        event.preventDefault()
        holdOwn(index)
      }}
    />`
  // the digits answer the open question, as the keycaps beside its replies promise; the next digit writes your own
  const latestAsk = useRef({ decisions, openIndex, hold })
  latestAsk.current = { decisions, openIndex, hold }
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const { decisions: asked, openIndex: at, hold: answer } = latestAsk.current
      const target = event.target as HTMLElement
      if (at === null || event.defaultPrevented || event.repeat) return
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || !/^[1-9]$/.test(event.key)) return
      if (target.closest('input, textarea, select, [role="menu"]')) return
      const digit = Number(event.key)
      const replies = shownReplies(asked[at]!.replies)
      if (!replies.length) return
      if (digit <= replies.length) answer(at, plainText(replies[digit - 1]!.label))
      else if (digit === replies.length + 1)
        rootRef.current?.querySelector<HTMLInputElement>(`input[data-own="${at}"]`)?.focus()
      else return
      event.preventDefault()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  const heldCount = Object.keys(held).length
  const pendingLabel = (answers ?? []).map((answer) => answer.reply).join(', ')
  // several replies are already listed above it: the line only says they are leaving
  const leaves = (answers?.length ?? 0) > 1 ? strings.answersLeave : strings.answerLeaves(pendingLabel)
  // no Send button: the last pick is the answer; Undo stands in its place while it waits
  const submit =
    quick === 'pending'
      ? html`<p class="pending">
          <span>${leaves}</span>
          <button class="answer" onClick=${undo} aria-label=${strings.undoLabel(pendingLabel)}>${strings.undo}</button>
        </p>`
      : quick === 'sending'
        ? html`<p class="pending">${strings.sending}</p>`
        : failed && canAnswer && heldCount
          ? html`<button class="answer" onClick=${() => onAnswer(answersOf(held))}>${strings.sendAgain}</button>`
          : canAnswer && decisions.length > 1 && heldCount > 0 && openIndex !== null && reopened === null
            ? html`<button class="quiet" onClick=${() => onAnswer(answersOf(held))}>${strings.sendNow}</button>`
            : null
  // opening the chat and setting the card aside live in its corner, beside its age: the row under it is the answer's
  const actions = submit ? html`<div class="actions">${submit}</div>` : null
  const sentNote =
    quick === 'sent'
      ? html`<p class="sent"><${Icon} name="check" size=${12} />${strings.sentTo(item.bot)}</p>`
      : failed
        ? html`<p class="note error" role="alert">${failed}</p>`
        : null
  if (!state || state.status === 'loading')
    return html`<div class="detail">
      <div class="skeleton small" role="status" aria-label=${strings.loadingItem}></div>
      ${actions}
    </div>`
  if (state.status === 'failed')
    return html`<div class="detail">
      <p class="note error" role="alert">${strings.unreadableContent(state.reason)}</p>
      ${actions}
    </div>`
  const { detail } = state
  const asks = detail.decisions.length > 0
  const longDescription = (detail.description?.length ?? 0) > LONG_DESCRIPTION
  // with an explanation above, the description folds even when short: the same facts are not shown twice
  const showDescription = descriptionOpen ?? (!longDescription && !detail.explanation)
  const history = historyAll ? detail.history : detail.history.slice(0, HISTORY_SHOWN)
  return html`<div class="detail" ref=${rootRef}>
    <p class="visually-hidden" role="status" aria-live="polite">
      ${quick === 'pending' ? leaves : quick === 'sent' ? strings.sentTo(item.bot) : ''}
    </p>
    <section class="decision" aria-label=${asks ? strings.botAsks : strings.itemStands}>
      <p class="who">
        <span
          class=${`dot ${confirmWaiting ? 'confirm' : item.status === 'needs_you' && !item.hasDecisions ? 'updates' : item.status}`}
        ></span
        ><strong>${room ? strings.inGroup(item.bot, room) : item.bot}</strong> ${waitLine(item, confirmWaiting)}
      </p>
      ${
        asks
          ? detail.decisions.map((decision, index) => {
              const several = detail.decisions.length > 1
              const number = several ? html`<span class="q-n tabular">${index + 1}.</span>` : null
              const reply = replyAt(index)
              const isOpen = index === openIndex
              // an answered question folds to one line, and stays one press away from a change
              if (!isOpen && reply !== undefined)
                return html`<div class="answered-line">
                  ${
                    canAnswer || quick === 'pending'
                      ? html`<button class="answered" onClick=${() => change(index)} title=${strings.change}>
                          <${Icon} name="check" size=${13} />
                          <span class="aq">${number}${plainText(decision.question)}</span>
                          <span class="ar">${reply}</span>
                          <span class="change">${strings.change}</span>
                        </button>`
                      : html`<p class="answered">
                          <${Icon} name="check" size=${13} />
                          <span class="aq">${number}${plainText(decision.question)}</span>
                          <span class="ar">${reply}</span>
                        </p>`
                  }
                </div>`
              // a question still to come, or left without an answer, waits as one muted line
              if (!isOpen && (canAnswer || given))
                return html`<p class="upcoming">${number}${plainText(decision.question)}</p>`
              const keyClass = `k tabular${isOpen ? ' key' : ''}`
              const replies = shownReplies(decision.replies)
              return html`<div class=${`ask-block${isOpen ? ' open' : ''}`}>
                <p class="q">${number}<${InlineText} parts=${parseInline(decision.question)} /></p>
                ${
                  replies.length
                    ? html`<ol class="replies" aria-label=${plainText(decision.question)}>
                          ${replies.map((option, at) => {
                            const label = plainText(option.label)
                            const chosen = reply === label
                            const inner = html`<span class=${keyClass} aria-hidden="true">${at + 1}</span>
                              <span class="label" title=${label}>${label}</span>
                              ${
                                option.recommended
                                  ? html`<span
                                      class="star"
                                      role="img"
                                      aria-label=${strings.recommended}
                                      title=${strings.recommended}
                                      ><${Icon} name="star" size=${13}
                                    /></span>`
                                  : null
                              }
                              ${chosen ? html`<span class="picked"><${Icon} name="check" size=${13} /></span>` : null}`
                            return html`<li class=${option.recommended ? 'recommended' : ''}>
                              ${
                                isOpen
                                  ? html`<button
                                      class=${`reply${chosen ? ' chosen' : ''}`}
                                      aria-pressed=${chosen}
                                      aria-keyshortcuts=${String(at + 1)}
                                      onClick=${() => hold(index, label)}
                                    >
                                      ${inner}
                                    </button>`
                                  : html`<div class=${`reply static${chosen ? ' chosen' : ''}`}>
                                      ${inner}${chosen ? html`<span class="visually-hidden">${strings.answeredMark}</span>` : null}
                                    </div>`
                              }
                            </li>`
                          })}
                          ${
                            isOpen
                              ? html`<li class="other">
                                  <label class="reply">
                                    <span class=${keyClass} aria-hidden="true">${replies.length + 1}</span>
                                    ${ownInput(index, strings.ownAnswer, strings.writeOwn)}
                                    ${
                                      typed[index]?.trim()
                                        ? html`<button
                                            class="enter"
                                            onClick=${() => holdOwn(index)}
                                            aria-label=${strings.send(null)}
                                          >
                                            <span class="k tabular key" aria-hidden="true">↵</span>
                                          </button>`
                                        : null
                                    }
                                  </label>
                                </li>`
                              : null
                          }
                        </ol>
                        ${decision.replies.length > MAX_REPLIES ? html`<p class="muted small">${strings.moreReplies(decision.replies.length - MAX_REPLIES)}</p>` : null}`
                    : isOpen
                      ? ownInput(index, strings.yourAnswer, strings.write, 'own')
                      : html`<p class="free muted">${strings.freeAnswer}</p>`
                }
              </div>`
            })
          : confirmWaiting
            ? html`<p class="confirm-note">${strings.confirmWaitingNote}</p>`
            : item.waitsOn
              ? html`<p class="q waits">${item.waitsOn}</p>`
              : null
      }
      ${detail.moreDecisions ? html`<p class="muted small">${strings.moreQuestions(detail.moreDecisions)}</p>` : null}
      ${
        asks
          ? html`${actions} ${sentNote} ${openNote ? html`<p class="note error" role="status">${openNote}</p>` : null}`
          : null
      }
    </section>
    ${
      detail.explanation
        ? html`<div class=${`explanation${asks ? '' : ' news'}`}>
            <div class=${explained ? '' : 'clamp3'} ref=${clampRef}><${Markdown} source=${detail.explanation} /></div>
            ${
              explained || clipped
                ? html`<button class="link" aria-expanded=${explained} onClick=${() => setExplained(!explained)}>
                    ${explained ? strings.showLess : strings.readMore}
                  </button>`
                : null
            }
          </div>`
        : null
    }
    ${asks ? null : html`${actions}${openNote ? html`<p class="note error" role="status">${openNote}</p>` : null}`}
    <${PullRequests} prs=${item.prs} />
    ${
      detail.description
        ? html`<${Fold}
            label=${strings.details}
            open=${showDescription}
            onToggle=${() => setDescriptionOpen(!showDescription)}
          >
            <${Markdown} source=${detail.description} />
          <//>`
        : null
    }
    ${
      detail.history.length
        ? html`<${Fold}
            label=${strings.history}
            note=${String(detail.history.length)}
            open=${historyOpen}
            onToggle=${() => setHistoryOpen(!historyOpen)}
          >
            <ol class="events">
              ${history.map(
                (event) =>
                  html`<li title=${event.text}>
                    <span class="muted tabular when">${whenLabel(event.at, now)}</span>
                    <span class="clamp2"
                      >${event.who === 'owner' ? html`<strong>${strings.you} · </strong>` : null}${event.text}</span
                    >
                  </li>`
              )}
            </ol>
            ${
              detail.history.length > HISTORY_SHOWN
                ? html`<button class="link" onClick=${() => setHistoryAll(!historyAll)}>
                    ${historyAll ? strings.showLess : strings.older(detail.history.length - HISTORY_SHOWN)}
                  </button>`
                : null
            }
          <//>`
        : null
    }
  </div>`
}

function Row({
  item,
  groupStatus,
  room,
  avatar,
  now,
  showBot,
  confirmWaiting,
  unread,
  expanded,
  inlineMode,
  detail,
  openNote,
  folds,
  snoozedHere,
  quick,
  answers,
  selected,
  onOpen,
  onOpenChat,
  onSnooze,
  onQuick,
  onAnswer,
  onUndo
}: {
  item: BotItem
  groupStatus: GroupKey
  /** The group whose room the item was raised in, by name. */
  room: string | null
  avatar: string | null
  now: number
  showBot: boolean
  confirmWaiting: boolean
  unread: boolean
  expanded: boolean
  inlineMode: boolean
  detail: DetailState | undefined
  openNote: string | null
  folds: { open: FocusRequest['open']; seq: number } | null
  snoozedHere: boolean
  quick: QuickState | undefined
  answers: Answer[] | undefined
  selected: boolean
  onOpen: () => void
  onOpenChat: () => void
  onSnooze: (until: number | null) => void
  onQuick: () => void
  onAnswer: (answers: Answer[]) => void
  onUndo: () => void
}) {
  // what waits on you (including confirm-waiting) gets hover triage actions (check for single-question recommended reply, clock for snooze)
  const triage = !expanded && (item.status === 'needs_you' || confirmWaiting) && !isSnoozed(item, now)
  const ask = askOf(item)
  // the pull request that most needs a look stands for all of them on the row
  const lead = [...item.prs].sort((a, b) => prSummary(a).rank - prSummary(b).rank)[0]
  const leadSummary = lead ? prSummary(lead) : null
  const strings = t().panel
  const by = room ? (showBot ? strings.inGroup(item.bot, room) : room) : null
  const prChip =
    lead && leadSummary && !expanded
      ? {
          tone: leadSummary.tone,
          text: `PR ${leadSummary.label}${item.prs.length > 1 ? ` +${item.prs.length - 1}` : ''}`
        }
      : null
  const dueChip = item.deadline ? { tone: item.deadline.overdue ? 'overdue' : '', text: item.deadline.label } : null
  const chipTitle = [
    dueChip?.text,
    ...item.prs.map((pr) => strings.prOf(`${pr.repo}#${pr.number}`, prSummary(pr).label))
  ]
    .filter(Boolean)
    .join('\n')
  const badge = (() => {
    if (isSnoozed(item, now))
      return expanded ? null : html`<span class="chip">${strings.snoozedUntil(dayLabel(item.snoozedUntil!))}</span>`
    if (confirmWaiting) {
      const confirmTitle = [strings.confirmWaitingNote, chipTitle].filter(Boolean).join('\n')
      return html`<span class="chip confirm" title=${confirmTitle}>${strings.confirmWaiting}</span>`
    }
    const chip = dueChip?.tone === 'overdue' ? dueChip : prChip?.tone === 'danger' ? prChip : (dueChip ?? prChip)
    return chip ? html`<span class=${`chip ${chip.tone}`.trim()} title=${chipTitle}>${chip.text}</span>` : null
  })()
  const showSub = !expanded && Boolean(by || ask || badge)
  const rowTooltip = [`#${item.number} ${item.title}`, showBot ? item.bot : null, ask].filter(Boolean).join('\n')
  return html`<li
    id=${`item-${item.number}`}
    class=${[expanded ? 'expanded' : triage ? 'triage' : '', selected ? 'selected' : ''].join(' ').trim()}
  >
    <button
      class="item"
      data-number=${item.number}
      aria-expanded=${inlineMode ? expanded : undefined}
      title=${rowTooltip}
      onClick=${onOpen}
    >
      <span class="row-status"><${StatusRing} status=${groupStatus} /></span>
      ${
        showBot
          ? html`<span class="row-face" title=${item.bot}
              ><${Avatar} name=${item.bot} src=${avatar} size=${16} round=${true}
            /></span>`
          : null
      }
      <span class="row-body">
        <span class="row-number tabular">#${item.number}</span>
        <span class="text">
          <span class="row-head">
            <span class=${`title ${expanded ? '' : 'clamp1'}`}>${item.title}</span>
            <span class="row-meta">
              ${
                unread
                  ? html`<span class="fresh" title=${strings.unreadChat}
                      ><span class="visually-hidden">${strings.unreadPrefix}</span></span
                    >`
                  : null
              }
              <span class="age tabular">${whenLabel(item.createdAt, now)}</span>
            </span>
          </span>
          ${
            showSub
              ? html`<span class="row-sub">
                  ${
                    by || ask
                      ? html`<span class="ask clamp1"
                          >${by ? html`<span class="by">${by}</span>` : null}${by && ask ? ' · ' : ''}${ask ?? ''}</span
                        >`
                      : null
                  }
                  ${badge}
                </span>`
              : null
          }
        </span>
      </span>
    </button>
    ${!expanded && openNote ? html`<p class="note error row-error" role="status">${openNote}</p>` : null}
    ${
      expanded
        ? html`<div class="cardbar">
            ${
              item.chatId || item.bot
                ? html`<button
                    class="icon-button small"
                    onClick=${onOpenChat}
                    title=${strings.openChat}
                    aria-label=${room ? strings.openGroupChat(room) : strings.openChatOf(item.bot)}
                  >
                    <${Icon} name="chat" size=${14} />
                  </button>`
                : null
            }
            ${
              // setting aside is for what waits on you (or awaits confirmation), and not once it is answered
              (item.status === 'needs_you' || confirmWaiting || isSnoozed(item, now)) &&
              (quick === undefined || typeof quick !== 'string')
                ? html`<${Snooze} item=${item} local=${snoozedHere} onSnooze=${onSnooze} compact=${true} />`
                : null
            }
          </div>`
        : null
    }
    ${
      triage
        ? html`<div class=${`quickbar${quick ? ' active' : ''}`}>
            ${
              quick === 'pending'
                ? html`<button
                    class="icon-button small undo"
                    onClick=${onUndo}
                    title=${strings.undoTitle(answers?.map((answer) => answer.reply).join(', ') ?? '')}
                    aria-label=${strings.undoLabel(answers?.map((answer) => answer.reply).join(', ') ?? '')}
                  >
                    ${strings.undo}
                  </button>`
                : quick === 'sending'
                  ? html`<span class="quick-note" role="status" aria-label=${strings.sendingNow}>…</span>`
                  : quick === 'sent'
                    ? html`<span class="quick-note sent" role="status" aria-label=${strings.sentShort(item.bot)}
                        ><${Icon} name="check" size=${14}
                      /></span>`
                    : html`${
                          quick
                            ? html`<span
                                class="quick-note error"
                                role="alert"
                                title=${(quick as { error: string }).error}
                                >!</span
                              >`
                            : item.quickReply
                              ? html`<button
                                  class="icon-button small send"
                                  onClick=${onQuick}
                                  data-tip=${strings.replyTip(item.quickReply.label, item.bot)}
                                  aria-label=${strings.replyLabel(item.quickReply.label, item.bot)}
                                >
                                  <${Icon} name="check" size=${14} />
                                </button>`
                              : null
                        }
                        <button
                          class="icon-button small"
                          onClick=${() => onSnooze(snoozeChoices(Date.now())[0]!.until)}
                          title=${strings.snoozeTomorrowKey}
                          aria-label=${strings.snoozeTomorrow}
                        >
                          <${Icon} name="clock" size=${14} />
                        </button>`
            }
          </div>`
        : null
    }
    ${
      expanded
        ? html`<${Detail}
            key=${folds?.seq ?? 0}
            item=${item}
            confirmWaiting=${confirmWaiting}
            room=${room}
            state=${detail}
            openNote=${openNote}
            quick=${quick}
            answers=${answers}
            onAnswer=${onAnswer}
            onUndo=${onUndo}
            folds=${folds?.open ?? []}
          />`
        : null
    }
  </li>`
}

/** An answer given from the panel: waiting out its undo delay, under way, gone, or refused with why. */
type QuickState = 'pending' | 'sending' | 'sent' | { error: string }
type Answer = { question: string; reply: string }

type RowActions = {
  quick: (item: BotItem) => QuickState | undefined
  answers: (item: BotItem) => Answer[] | undefined
  onQuick: (item: BotItem, answers?: Answer[]) => void
  onUndo: (item: BotItem) => void
  selected: number | null
  expanded: number | null
  inlineMode: boolean
  details: Record<number, DetailState>
  openNote: { number: number; text: string } | null
  foldsOpen: { number: number; open: FocusRequest['open']; seq: number } | null
  onOpen: (item: BotItem) => void
  onOpenChat: (item: BotItem) => void
  onSnooze: (item: BotItem, until: number | null) => void
}

function Group({
  group,
  board,
  showBot,
  numberChars,
  actions,
  onToggle,
  onMore
}: {
  group: GroupView
  board: Board
  showBot: boolean
  numberChars: number
  actions: RowActions
  onToggle: () => void
  onMore: () => void
}) {
  return html`<section class="group" style=${`--bot-item-number-chars:${numberChars}`}>
    <button class="group-head" aria-expanded=${group.open} onClick=${onToggle}>
      <span class="group-label">${group.label}</span>
      <span class="group-count tabular">${group.count}</span>
      <span class="chevron"><${Icon} name="chevron" size=${12} /></span>
    </button>
    ${
      group.open
        ? html`<ul class="rows" aria-label=${group.label}>
              ${group.rows.map(
                (item) =>
                  html`<${Row}
                    key=${item.number}
                    item=${item}
                    groupStatus=${group.status}
                    room=${board.groups.find((entry) => entry.id === item.groupId)?.name ?? null}
                    avatar=${board.avatars[item.bot] ?? null}
                    now=${board.loadedAt}
                    showBot=${showBot}
                    confirmWaiting=${isConfirmWaiting(item, board.loadedAt, board.chats)}
                    unread=${isItemUnread(item, board.loadedAt, board.chats)}
                    expanded=${actions.expanded === item.number}
                    inlineMode=${actions.inlineMode}
                    detail=${actions.details[item.number]}
                    openNote=${actions.openNote?.number === item.number ? actions.openNote.text : null}
                    folds=${actions.foldsOpen?.number === item.number ? actions.foldsOpen : null}
                    snoozedHere=${board.snoozedHere.includes(item.number)}
                    quick=${actions.quick(item)}
                    answers=${actions.answers(item)}
                    selected=${actions.selected === item.number}
                    onOpen=${() => actions.onOpen(item)}
                    onOpenChat=${() => actions.onOpenChat(item)}
                    onSnooze=${(until: number | null) => actions.onSnooze(item, until)}
                    onQuick=${() => actions.onQuick(item)}
                    onAnswer=${(answers: Answer[]) => actions.onQuick(item, answers)}
                    onUndo=${() => actions.onUndo(item)}
                  />`
              )}
            </ul>
            ${
              group.hidden > 0 || group.canCollapse
                ? html`<button class="more" onClick=${onMore}>
                    ${group.hidden > 0 ? moreLabel(group.hidden) : t().panel.showLess}
                  </button>`
                : null
            }`
        : null
    }
  </section>`
}
const toggle = (list: GroupKey[], status: GroupKey) =>
  list.includes(status) ? list.filter((s) => s !== status) : [...list, status]

export function App() {
  const [board, setBoard] = useState<Board | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [scope, setScope] = useState<Scope>(EVERY_BOT)
  const [open, setOpen] = useState<GroupKey[]>(DEFAULT_OPEN)
  const [uncapped, setUncapped] = useState<GroupKey[]>([])
  const [expanded, setExpanded] = useState<number | null>(null)
  const [details, setDetails] = useState<Record<number, DetailState>>({})
  const [openNote, setOpenNote] = useState<{ number: number; text: string } | null>(null)

  const retry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  /** A worker that restarts (an update, a reload) drops the first read: retried a few times, quickly. */
  async function refresh(attempt = 0): Promise<void> {
    setLoading(true)
    let retrying = false
    try {
      setBoard(await orca.plugin.request('board.load', undefined, { timeoutMs: 45_000 }))
      setDetails({})
      setError(null)
    } catch (failure) {
      if (attempt < FIRST_READ_RETRIES) {
        retrying = true
        retry.current = setTimeout(() => void refresh(attempt + 1), RETRY_AFTER_MS)
        return
      }
      setError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      // between attempts the read is still under way, so the refresh button stays busy
      if (!retrying) setLoading(false)
    }
  }

  // a reply from the row leaves after a few seconds, so a slip of the finger can still be taken back
  const [quick, setQuick] = useState<Record<string, QuickState>>({})
  const [quickAnswers, setQuickAnswers] = useState<Record<string, Answer[]>>({})
  const quickKey = (item: BotItem) => `${item.number}:${item.questionId ?? ''}`
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({})
  const [announce, setAnnounce] = useState<string | null>(null)
  function say(text: string): void {
    setAnnounce(text)
    setTimeout(() => setAnnounce((current) => (current === text ? null : current)), 6_000)
  }
  /** The row's one gesture sends the recommended reply; the card sends what was picked for each question. */
  function quickAnswer(item: BotItem, answers?: Answer[]): void {
    const key = quickKey(item)
    const given =
      answers ?? (item.quickReply ? [{ question: item.quickReply.question, reply: item.quickReply.label }] : [])
    // a refused answer can be sent again; one waiting or gone cannot be sent twice
    if (!given.length || (quick[key] && typeof quick[key] === 'string')) return
    setQuickAnswers((all) => ({ ...all, [key]: given }))
    setQuick((all) => ({ ...all, [key]: 'pending' }))
    // an unfolded card says it itself; a folded row has only this line to say so
    if (expanded !== item.number) say(t().panel.answerLeaves(given.map((answer) => answer.reply).join(', ')))
    timers.current[key] = setTimeout(() => void deliver(item, key, given), UNDO_MS)
  }
  function undoQuick(item: BotItem): void {
    const key = quickKey(item)
    clearTimeout(timers.current[key])
    delete timers.current[key]
    setAnnounce(null)
    setQuick((all) => {
      const next = { ...all }
      delete next[key]
      return next
    })
    // an unfolded card puts the keyboard back on the question itself
    if (expanded !== item.number)
      document.querySelector<HTMLButtonElement>(`button.item[data-number="${item.number}"]`)?.focus()
  }
  async function deliver(item: BotItem, key: string, answers: Answer[]): Promise<void> {
    delete timers.current[key]
    setQuick((all) => ({ ...all, [key]: 'sending' }))
    // the card is about to leave Needs you: the keyboard goes on with the next one
    const rows = [...document.querySelectorAll<HTMLButtonElement>('button.item[data-number]')]
    const at = rows.findIndex((row) => row.dataset.number === String(item.number))
    const hadFocus = at >= 0 && rows[at]!.closest('li')?.contains(document.activeElement)
    try {
      const answer = await orca.plugin.request('item.answer', {
        number: item.number,
        bot: item.bot,
        answers
      })
      setQuick((all) => ({
        ...all,
        [key]: answer.sent ? 'sent' : { error: answer.reason ?? t().panel.notSent }
      }))
      if (answer.sent) {
        // an unfolded card says it is sent itself
        if (latest.current.expanded !== item.number)
          say(
            t().panel.quickSent(
              answers.map((answer) => answer.reply).join(', '),
              item.bot,
              item.number,
              t().status.waiting
            )
          )
        if (hadFocus) (rows[at + 1] ?? rows[at - 1])?.focus()
      }
    } catch (failure) {
      setQuick((all) => ({ ...all, [key]: { error: failure instanceof Error ? failure.message : String(failure) } }))
    }
  }

  async function toggleItem(item: ItemOpenTarget): Promise<void> {
    if (expanded === item.number) return setExpanded(null)
    setExpanded(item.number)
    setOpenNote(null)
    if (details[item.number]?.status === 'ready') return
    setDetails((all) => ({ ...all, [item.number]: { status: 'loading' } }))
    try {
      const detail = await orca.plugin.request('item.show', { number: item.number, bot: item.bot })
      setDetails((all) => ({ ...all, [item.number]: { status: 'ready', detail } }))
    } catch (failure) {
      const reason = failure instanceof Error ? failure.message : String(failure)
      setDetails((all) => ({ ...all, [item.number]: { status: 'failed', reason } }))
    }
  }

  async function openNativeHome(item: ItemOpenTarget): Promise<void> {
    setOpenNote(null)
    try {
      const answer = await orca.plugin.request('item.open', {
        number: item.number,
        botId: item.botId,
        bot: item.bot
      })
      setOpenNote(answer.opened ? null : { number: item.number, text: answer.reason ?? t().panel.itemNotOpened })
    } catch (failure) {
      setOpenNote({ number: item.number, text: failure instanceof Error ? failure.message : String(failure) })
    }
  }

  const itemOpener = createItemOpener(DEFAULT_ITEM_OPEN_MODE, {
    openNativeHome,
    toggleInlineDetail: toggleItem
  })

  async function openChat(item: BotItem): Promise<void> {
    if (!item.chatId && !item.bot) return
    try {
      const answer = await orca.plugin.request('chat.open', { chatId: item.chatId, bot: item.bot })
      setOpenNote(answer.opened ? null : { number: item.number, text: answer.reason ?? t().panel.chatNotOpened })
    } catch (failure) {
      setOpenNote({ number: item.number, text: failure instanceof Error ? failure.message : String(failure) })
    }
  }

  async function snooze(item: BotItem, until: number | null): Promise<void> {
    try {
      setBoard(await orca.plugin.request('item.snooze', { number: item.number, until }))
      // set aside, it leaves its group: fold it rather than follow it to Snoozed
      if (until !== null) setExpanded(null)
    } catch (failure) {
      setOpenNote({ number: item.number, text: failure instanceof Error ? failure.message : String(failure) })
    }
  }

  // an answered card moves to Waiting: its group opens so the card stays in sight, still unfolded
  useEffect(() => {
    if (expanded === null || !board) return
    const item = board.items.find((candidate) => candidate.number === expanded)
    if (!item || isSnoozed(item, board.loadedAt)) return
    const key: GroupKey = groupOf(item, board.loadedAt, board.chats)
    setOpen((list) => (list.includes(key) ? list : [...list, key]))
  }, [board])

  // the worker reads the bots on its own and says when what they show changed
  useEffect(() => {
    const subscription = orca.plugin.on('board.changed', (next) => setBoard(next))
    return () => subscription.dispose()
  }, [])

  // an item another surface asked to show: unfolded once the board holds it
  const [focus, setFocus] = useState<FocusRequest | null>(null)
  const [foldsOpen, setFoldsOpen] = useState<{ number: number; open: FocusRequest['open']; seq: number } | null>(null)
  useEffect(() => {
    const subscription = orca.plugin.on('item.focus', (request) => setFocus(request))
    return () => subscription.dispose()
  }, [])
  useEffect(() => {
    if (focus === null || !board) return
    const item = board.items.find((candidate) => candidate.number === focus.number)
    // an item no longer open is dropped rather than unfolded on a later refresh
    if (!item) return setFocus(null)
    setFoldsOpen({ number: item.number, open: focus.open ?? [], seq: Date.now() })
    setFocus(null)
    setScope(EVERY_BOT)
    const key: GroupKey = isSnoozed(item, Date.now()) ? 'snoozed' : groupOf(item, board.loadedAt, board.chats)
    setOpen((list) => (list.includes(key) ? list : [...list, key]))
    setUncapped((list) => (list.includes(key) ? list : [...list, key]))
    // unfold: false only selects the card, as J and K do, so its triage bar shows
    if (focus.unfold === false) {
      setSelected(item.number)
      setTimeout(
        () => document.querySelector<HTMLButtonElement>(`button.item[data-number="${item.number}"]`)?.focus(),
        100
      )
      return
    }
    if (expanded !== item.number) void toggleItem(item)
    setTimeout(() => document.getElementById(`item-${item.number}`)?.scrollIntoView({ block: 'start' }), 100)
  }, [focus, board])

  useEffect(() => {
    void refresh()
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void refresh(FIRST_READ_RETRIES)
    }, REFRESH_EVERY_MS)
    return () => {
      clearInterval(timer)
      clearTimeout(retry.current)
    }
  }, [])

  const view = useMemo(
    () => (board ? buildView(board, { ...scope, open, uncapped }) : null),
    [board, scope, open, uncapped]
  )

  // the keyboard walks the rows on screen, top to bottom; a row's own keys act on the selected card
  const [keysShown, setKeysShown] = useState(false)
  // the card J and K reached: Enter sends only there, never on a card focused by a click or Tab
  const [selected, setSelected] = useState<number | null>(null)
  const latest = useRef({ view, board, expanded, selected })
  latest.current = { view, board, expanded, selected }
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (event.metaKey || event.ctrlKey || event.altKey || target.closest('input, textarea, select, [role="menu"]'))
        return
      const rows = [...document.querySelectorAll<HTMLButtonElement>('button.item[data-number]')]
      const own = target.closest('li')?.querySelector<HTMLButtonElement>('button.item[data-number]')
      const at = own ? rows.indexOf(own) : -1
      const { board: current, expanded: open, selected: picked } = latest.current
      const item = at >= 0 ? current?.items.find((one) => String(one.number) === rows[at]!.dataset.number) : undefined
      const move = (step: number) => {
        const next = rows[at < 0 ? (step > 0 ? 0 : rows.length - 1) : Math.max(0, Math.min(rows.length - 1, at + step))]
        if (!next) return
        next.focus()
        next.scrollIntoView({ block: 'nearest' })
        setSelected(Number(next.dataset.number))
      }
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
      // arrows scroll the panel as usual until a card has the focus; J and K start from the top
      if (key === 'j' || (key === 'ArrowDown' && at >= 0)) move(1)
      else if (key === 'k' || (key === 'ArrowUp' && at >= 0)) move(-1)
      else if (key === '?') setKeysShown((shown) => !shown)
      else if (key === 'Escape' && keysShown) setKeysShown(false)
      else if (!item) return
      else if (key === 'Enter' && !event.repeat && picked === item.number && open !== item.number && item.quickReply)
        quickAnswer(item)
      else if (key === 'ArrowRight' && open !== item.number) void itemOpener.openItem(item)
      else if ((key === 'ArrowLeft' || key === 'Escape') && open === item.number) void toggleItem(item)
      else if (
        key === 'r' &&
        (item.status === 'needs_you' || isConfirmWaiting(item, current?.loadedAt ?? Date.now(), current?.chats ?? null))
      )
        void snooze(item, snoozeChoices(Date.now())[0]!.until)
      else if (key === 'c' && (item.chatId || item.bot)) void openChat(item)
      else return
      event.preventDefault()
    }
    // a click elsewhere ends the keyboard selection, so Enter goes back to unfolding
    const onPointer = () => setSelected(null)
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
    }
  })

  const strings = t().panel
  const refreshButton = html`<button
    class="icon-button"
    aria-label=${strings.refresh}
    title=${strings.refresh}
    aria-disabled=${loading}
    aria-busy=${loading}
    onClick=${() => !loading && void refresh(FIRST_READ_RETRIES)}
  >
    <${Icon} name="refresh" spin=${loading} />
  </button>`

  if (!board || !view) {
    return html`<main>
      <div class="header">
        <div style="flex:1">
          <p class="headline">${strings.title}</p>
          <p class="since">${error ? strings.readFailed : strings.reading}</p>
        </div>
        ${refreshButton}
      </div>
      ${
        error
          ? html`<div class="notice danger" role="alert"><strong>${strings.cannotRead}</strong>${error}</div>`
          : html`<div class="skeleton"></div>
              <div class="skeleton"></div>
              <div class="skeleton"></div>`
      }
    </main>`
  }

  const scopeName = view.bot ?? view.teams.find((team) => team.id === view.team)?.name ?? null
  const numberChars = view.groups.reduce(
    (widest, group) => group.rows.reduce((max, row) => Math.max(max, `#${row.number}`.length), widest),
    3
  )
  return html`<main>
    <div class="header">
      <div style="flex:1;min-width:0">
        <p class="headline">${view.headline ?? (scopeName ? strings.nothingFor(scopeName) : strings.nothing)}</p>
        <p class="since">
          ${view.unreadCount ? html`<strong class="fresh-count">${strings.unread(view.unreadCount)}</strong>${view.since ? ' · ' : ''}` : null}${view.since ? (view.unreadCount ? view.since.charAt(0).toLowerCase() + view.since.slice(1) : view.since) : view.unreadCount ? null : strings.carryOn}
        </p>
      </div>
      <button
        class="icon-button"
        aria-label=${strings.keysTitle}
        title=${`${strings.keysTitle} (?)`}
        aria-expanded=${keysShown}
        onClick=${() => setKeysShown(!keysShown)}
      >
        <${Icon} name="keyboard" />
      </button>
      ${refreshButton}
    </div>
    ${
      keysShown
        ? html`<dl class="keys" aria-label=${strings.keysTitle}>
            <dt><kbd>J</kbd> <kbd>K</kbd></dt>
            <dd>${strings.keys.move}</dd>
            <dt><kbd>↵</kbd></dt>
            <dd>${strings.keys.send}</dd>
            <dt><kbd>1</kbd>…<kbd>9</kbd></dt>
            <dd>${strings.keys.pick}</dd>
            <dt><kbd>→</kbd> <kbd>←</kbd></dt>
            <dd>${strings.keys.fold}</dd>
            <dt><kbd>R</kbd></dt>
            <dd>${strings.keys.snooze}</dd>
            <dt><kbd>C</kbd></dt>
            <dd>${strings.keys.chat}</dd>
            <dt><kbd>?</kbd></dt>
            <dd>${strings.keys.help}</dd>
          </dl>`
        : null
    }
    <p class="announce" role="status" aria-live="polite">${announce ?? ''}</p>
    <${BotStrip}
      bots=${view.bots}
      teams=${view.teams}
      current=${{ bot: view.bot, group: view.team }}
      onPick=${setScope}
    />
    ${
      board.failures.length
        ? html`<div class="notice" role="status">
            <strong>${strings.partial}</strong
            >${board.failures.map((failure) => html`<div>${strings.failure(failure.bot, failure.reason)}</div>`)}
          </div>`
        : null
    }
    ${error ? html`<div class="notice danger" role="alert"><strong>${strings.refreshFailed}</strong>${error}</div>` : null}
    ${
      view.empty
        ? html`<div class="empty">
            <strong>${view.empty === 'filtered' ? strings.noneFiltered : strings.nothing}</strong>
            <span class="muted">${view.empty === 'filtered' ? strings.pickOther : strings.carryOn}</span>
          </div>`
        : view.groups.map(
            (group) =>
              html`<${Group}
                key=${group.status}
                group=${group}
                board=${board}
                showBot=${view.bot === null}
                numberChars=${numberChars}
                actions=${{
                  expanded,
                  inlineMode: itemOpener.mode === 'inline',
                  details,
                  openNote,
                  foldsOpen,
                  quick: (item: BotItem) => quick[quickKey(item)],
                  answers: (item: BotItem) => quickAnswers[quickKey(item)],
                  onQuick: quickAnswer,
                  onUndo: undoQuick,
                  selected,
                  onOpen: (item: BotItem) => void itemOpener.openItem(item),
                  onOpenChat: openChat,
                  onSnooze: snooze
                }}
                onToggle=${() => setOpen((list) => toggle(list, group.status))}
                onMore=${() => setUncapped((list) => toggle(list, group.status))}
              />`
          )
    }
  </main>`
}
