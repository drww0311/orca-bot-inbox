import { assert, test } from 'orca/testing'
import type { Board, LinkedPr } from '../protocol'
import { DAY, NOW, inLanguage, item } from '../test-fixtures'
import {
  buildView,
  DEFAULT_OPEN,
  isItemUnread,
  moreLabel,
  NEEDS_YOU_CAP,
  prSummary,
  ROW_CAP,
  snoozeChoices
} from './view'

const board = (
  items: Board['items'],
  avatars: Board['avatars'] = {},
  chats: Board['chats'] = null,
  groups: Board['groups'] = []
): Board => ({
  loadedAt: NOW,
  failures: [],
  items,
  groups,
  avatars,
  snoozedHere: [],
  chats
})
const chosen = { bot: null, group: null, open: DEFAULT_OPEN, uncapped: [] }

const sample = board(
  [
    item({ number: 81, bot: 'Release Manager', createdAt: NOW - 8 * DAY }),
    item({ number: 82, bot: 'Release Manager', createdAt: NOW - DAY }),
    item({ number: 23, bot: 'DevEx Engineer', createdAt: NOW - 2 * DAY }),
    item({ number: 88, bot: 'Bot Father', status: 'waiting' }),
    item({ number: 98, bot: 'Bot Father', status: 'in_progress' })
  ],
  { 'Release Manager': 'data:image/svg+xml;base64,AA' }
)

test('the header says how many wait, at how many bots, and since when', () => {
  const view = buildView(sample, chosen)
  assert.equal(view.headline, "3 cartes t'attendent chez 2 bots")
  assert.equal(view.since, 'La plus ancienne depuis le 17/11.')
  assert.equal(buildView(board([item({ number: 1, createdAt: NOW - 3 * DAY })]), chosen).headline, "1 carte t'attend")
  assert.equal(
    buildView(board([item({ number: 1, createdAt: NOW - 3 * DAY })]), chosen).since,
    'La plus ancienne depuis 3 j.'
  )
})

test('the bot strip puts who waits on you first, with its mascot', () => {
  assert.deepEqual(
    buildView(sample, chosen).bots.map((bot) => [bot.name, bot.needsYou, bot.open, bot.avatar !== null]),
    [
      ['Release Manager', 2, 2, true],
      ['DevEx Engineer', 1, 1, false],
      ['Bot Father', 0, 2, false]
    ]
  )
})

test('groups come in order, waiting folded, and a long group shows six rows then the rest', () => {
  const view = buildView(sample, chosen)
  assert.deepEqual(
    view.groups.map((group) => [group.label, group.count, group.open]),
    [
      ['Besoin de toi', 3, true],
      ['En cours', 1, true],
      ['En attente', 1, false]
    ]
  )
  const needs = board(Array.from({ length: NEEDS_YOU_CAP + 3 }, (_, at) => item({ number: at + 1 })))
  const [capped] = buildView(needs, chosen).groups
  assert.deepEqual([capped.rows.length, capped.hidden, capped.canCollapse], [NEEDS_YOU_CAP, 3, false])
  assert.equal(moreLabel(capped.hidden), 'Voir les 3 autres')
  assert.equal(moreLabel(1), "Voir l'autre carte")
  const [all] = buildView(needs, { ...chosen, uncapped: ['needs_you'] }).groups
  assert.deepEqual([all.rows.length, all.hidden, all.canCollapse], [NEEDS_YOU_CAP + 3, 0, true])
  const waiting = board(Array.from({ length: ROW_CAP + 2 }, (_, at) => item({ number: at + 1, status: 'waiting' })))
  const [folded] = buildView(waiting, { ...chosen, open: ['waiting'] }).groups
  assert.deepEqual([folded.rows.length, folded.hidden], [ROW_CAP, 2])
})

test('filters narrow the list, fall back when their value left, and tell a filtered list from an empty one', () => {
  assert.deepEqual(
    buildView(sample, { ...chosen, bot: 'Bot Father' }).groups.map((group) => group.label),
    ['En cours', 'En attente']
  )
  assert.equal(buildView(sample, { ...chosen, bot: 'Bot Father' }).headline, null)
  assert.equal(
    buildView(sample, { ...chosen, bot: 'Release Manager' }).headline,
    "Release Manager : 2 cartes t'attendent"
  )
  assert.equal(buildView(sample, { ...chosen, bot: 'Gone' }).bot, null)
  assert.equal(
    buildView(board(sample.items.filter((row) => row.bot !== 'DevEx Engineer')), { ...chosen, bot: 'DevEx Engineer' })
      .bot,
    null
  )
  assert.equal(buildView(board([]), chosen).empty, 'none')
})

test("a group's tile shows its members' faces in order and narrows the list to their items", () => {
  const devGroup = { id: 'g1', name: 'Dev Group', members: ['Security Officer', 'Release Manager', 'DevEx Engineer'] }
  const idle = { id: 'g2', name: 'Idle', members: ['Daily Reporter'] }
  const grouped = board(sample.items, { 'Release Manager': 'data:image/svg+xml;base64,AA' }, null, [devGroup, idle])
  const all = buildView(grouped, chosen)
  assert.deepEqual(
    all.teams.map((team) => [
      team.name,
      team.members.map((m) => [m.name, m.avatar !== null]),
      team.needsYou,
      team.open
    ]),
    [
      [
        'Dev Group',
        [
          ['Security Officer', false],
          ['Release Manager', true],
          ['DevEx Engineer', false]
        ],
        3,
        3
      ]
    ]
  )
  const narrowed = buildView(grouped, { ...chosen, group: 'g1' })
  assert.equal(narrowed.team, 'g1')
  assert.deepEqual(narrowed.groups.flatMap((group) => group.rows.map((row) => row.bot)).sort(), [
    'DevEx Engineer',
    'Release Manager',
    'Release Manager'
  ])
  assert.equal(narrowed.headline, "Dev Group : 3 cartes t'attendent chez 2 bots")
  assert.equal(buildView(grouped, { ...chosen, bot: 'Bot Father', group: 'g1' }).team, null)
  assert.equal(buildView(grouped, { ...chosen, group: 'g2' }).team, null)
})

test('a snoozed item leaves its group and the count for a folded Reportées group, soonest first', () => {
  const view = buildView(
    board([
      item({ number: 1 }),
      item({ number: 2, snoozedUntil: NOW + 3 * DAY }),
      item({ number: 3, status: 'in_progress', snoozedUntil: NOW + DAY })
    ]),
    chosen
  )
  assert.equal(view.headline, "1 carte t'attend")
  assert.deepEqual(
    view.groups.map((group) => [group.status, group.open, group.rows.map((row) => row.number)]),
    [
      ['needs_you', true, [1]],
      ['snoozed', false, [3, 2]]
    ]
  )
})

test('a pull request reads worst first: failing checks, running, open, draft, unchecked, then done', () => {
  const pr = (fields: Partial<LinkedPr>): LinkedPr => ({
    repo: 'a/b',
    number: 1,
    url: 'u',
    title: null,
    state: 'open',
    checks: null,
    ...fields
  })
  const labels = [
    pr({ state: 'merged' }),
    pr({ state: null }),
    pr({ state: 'draft' }),
    pr({ checks: 'success' }),
    pr({ checks: 'pending' }),
    pr({ checks: 'failure' })
  ]
    .sort((x, y) => prSummary(x).rank - prSummary(y).rank)
    .map((one) => prSummary(one).label)
  assert.deepEqual(labels, ['checks en échec', 'checks en cours', 'checks OK', 'brouillon', '#1', 'mergée'])
})

test('a snooze ends on a later morning at nine: tomorrow, the next Monday, a week out', () => {
  // a Wednesday afternoon
  const now = new Date(2026, 10, 25, 15, 30).getTime()
  assert.deepEqual(
    snoozeChoices(now).map((choice) => [choice.label, new Date(choice.until).toString().slice(0, 21)]),
    [
      ['demain', new Date(2026, 10, 26, 9).toString().slice(0, 21)],
      ['lundi', new Date(2026, 10, 30, 9).toString().slice(0, 21)],
      ['dans une semaine', new Date(2026, 11, 2, 9).toString().slice(0, 21)]
    ]
  )
})

test('on a Sunday Monday is tomorrow, and on a Monday it is a week out: each day is offered once', () => {
  const sunday = new Date(2026, 10, 29, 15).getTime()
  const monday = new Date(2026, 10, 30, 15).getTime()
  assert.deepEqual(
    snoozeChoices(sunday).map((choice) => choice.label),
    ['demain', 'dans une semaine']
  )
  assert.deepEqual(
    snoozeChoices(monday).map((choice) => choice.label),
    ['demain', 'lundi']
  )
  assert.match(snoozeChoices(sunday)[0]!.name, /^Reporter à lundi 30 novembre, 9 h$/)
})

test('the English header counts with plurals, and the folds and snoozes read in English', async () => {
  await inLanguage('en', () => {
    const view = buildView(sample, chosen)
    assert.equal(view.headline, '3 items need you across 2 bots')
    assert.equal(view.since, 'Oldest one waiting since Nov 17.')
    assert.equal(buildView(board([item({ number: 1, createdAt: NOW - 3 * DAY })]), chosen).headline, '1 item needs you')
    assert.equal(buildView(sample, { ...chosen, bot: 'Release Manager' }).headline, 'Release Manager: 2 items need you')
    assert.deepEqual(
      view.groups.map((group) => group.label),
      ['Needs you', 'In progress', 'Waiting']
    )
    assert.equal(moreLabel(1), 'Show 1 more')
    assert.equal(moreLabel(3), 'Show 3 more')
    assert.equal(
      prSummary({ repo: 'a/b', number: 1, url: 'u', title: null, state: 'open', checks: 'failure' }).label,
      'checks failing'
    )
    const sunday = new Date(2026, 10, 29, 15).getTime()
    assert.deepEqual(
      snoozeChoices(sunday).map((choice) => [choice.label, choice.name, choice.when]),
      [
        ['tomorrow', 'Snooze until Monday, November 30, 9 AM', 'Mon, Nov 30, 9 AM'],
        ['in a week', 'Snooze until Sunday, December 6, 9 AM', 'Sun, Dec 6, 9 AM']
      ]
    )
  })
})

test('the Japanese header, groups, PR labels and snooze choices read in Japanese', async () => {
  await inLanguage('ja', () => {
    const view = buildView(sample, chosen)
    assert.equal(view.headline, '要対応 3件（2つのBot）')
    assert.equal(view.since, '最も古い待機は11/17から。')
    assert.equal(buildView(board([item({ number: 1, createdAt: NOW - 3 * DAY })]), chosen).headline, '要対応 1件')
    assert.equal(buildView(sample, { ...chosen, bot: 'Release Manager' }).headline, 'Release Manager: 要対応 2件')
    assert.deepEqual(
      view.groups.map((group) => group.label),
      ['要対応', '進行中', '待機中']
    )
    assert.equal(moreLabel(3), 'ほか 3件を表示')
    assert.equal(
      prSummary({ repo: 'a/b', number: 1, url: 'u', title: null, state: 'open', checks: 'failure' }).label,
      'チェック失敗'
    )
    const sunday = new Date(2026, 10, 29, 15).getTime()
    assert.deepEqual(
      snoozeChoices(sunday).map((choice) => [choice.label, choice.name, choice.when]),
      [
        ['明日', '11月30日(月) 9:00までスヌーズ', '11/30(月) 9:00'],
        ['1週間後', '12月6日(日) 9:00までスヌーズ', '12/6(日) 9:00']
      ]
    )
  })
})

test('Updates group is separate between needs_you and in_progress, open by default, collapsible, capped, and hides when empty', async () => {
  const chats = {
    'c-done-unread': { bot: 'メインBot', state: 'done', unread: true },
    'c-working-unread': { bot: '作業Bot', state: 'working', unread: true },
    'c-idle': { bot: '日報Bot', state: 'idle', unread: false }
  }
  const data = board(
    [
      item({ number: 1, bot: 'メインBot', status: 'needs_you', hasDecisions: true, createdAt: NOW - DAY }),
      item({ number: 5, bot: 'メインBot', status: 'needs_you', hasDecisions: false, createdAt: NOW - 2 * DAY }),
      item({ number: 2, bot: 'メインBot', status: 'in_progress', chatId: 'c-done-unread', createdAt: NOW - 5 * DAY }),
      item({ number: 3, bot: '作業Bot', status: 'in_progress', chatId: 'c-working-unread', createdAt: NOW - 2 * DAY }),
      item({
        number: 4,
        bot: '日報Bot',
        status: 'in_progress',
        chatId: 'c-idle',
        snoozedUntil: NOW + DAY,
        createdAt: NOW - 3 * DAY
      })
    ],
    {},
    chats
  )
  assert.equal(DEFAULT_OPEN.includes('updates'), true)
  await inLanguage('ja', () => {
    const view = buildView(data, chosen)
    assert.equal(view.headline, '要対応 3件')
    assert.equal(view.unreadCount, 1)
    assert.deepEqual(
      view.groups.map((group) => [group.status, group.label, group.open, group.rows.map((row) => row.number)]),
      [
        ['needs_you', '要対応', true, [1]],
        ['updates', '確認・報告', true, [5, 2]],
        ['in_progress', '進行中', true, [3]],
        ['snoozed', 'スヌーズ中', false, [4]]
      ]
    )
    assert.deepEqual(
      view.bots.map((bot) => [bot.name, bot.needsYou, bot.hasUnread]),
      [
        ['メインBot', 3, true],
        ['作業Bot', 0, false],
        ['日報Bot', 0, false]
      ]
    )
    const collapsed = buildView(data, { ...chosen, open: ['needs_you', 'in_progress'] })
    assert.equal(collapsed.groups.find((group) => group.status === 'updates')?.open, false)
  })
  await inLanguage('en', () => {
    assert.equal(buildView(data, chosen).groups.find((group) => group.status === 'updates')?.label, 'Updates')
  })
  assert.equal(buildView(data, chosen).groups.find((group) => group.status === 'updates')?.label, 'Mises à jour')

  // updates group caps at ROW_CAP and expands with uncapped: ['updates']
  const manyUpdates = board(
    Array.from({ length: ROW_CAP + 2 }, (_, at) => item({ number: at + 1, status: 'needs_you', hasDecisions: false }))
  )
  const [capped] = buildView(manyUpdates, chosen).groups
  assert.equal(capped.status, 'updates')
  assert.deepEqual([capped.rows.length, capped.hidden, capped.canCollapse], [ROW_CAP, 2, false])
  const [uncapped] = buildView(manyUpdates, { ...chosen, uncapped: ['updates'] }).groups
  assert.deepEqual([uncapped.rows.length, uncapped.hidden, uncapped.canCollapse], [ROW_CAP + 2, 0, true])
})

test('header unreadCount, bot strip hasUnread, and row unread stay strictly aligned across filters and snoozes', () => {
  const chats = {
    'c-main-unread': { bot: 'メインBot', state: 'done', unread: true },
    'c-main-read': { bot: 'メインBot', state: 'done', unread: false },
    'c-docs-orphan': { bot: '社内資料Bot', state: 'done', unread: true },
    'c-docs-read': { bot: '社内資料Bot', state: 'done', unread: false },
    'c-snoozed-unread': { bot: '日報Bot', state: 'done', unread: true }
  }
  const data = board(
    [
      item({ number: 67, bot: 'メインBot', status: 'needs_you', chatId: 'c-main-read' }),
      item({ number: 68, bot: 'メインBot', status: 'in_progress', chatId: 'c-main-unread' }),
      item({ number: 58, bot: '社内資料Bot', status: 'needs_you', chatId: 'c-docs-read' }),
      item({ number: 70, bot: '日報Bot', status: 'needs_you', chatId: 'c-snoozed-unread', snoozedUntil: NOW + DAY })
    ],
    {},
    chats
  )
  const allView = buildView(data, chosen)
  const visibleUnreadRows = allView.groups
    .filter((group) => group.status !== 'snoozed')
    .flatMap((group) => group.rows)
    .filter((row) => isItemUnread(row, data.loadedAt, data.chats))
  assert.equal(allView.unreadCount, visibleUnreadRows.length)
  assert.equal(allView.unreadCount, 1)
  assert.deepEqual(
    allView.bots.map((bot) => [bot.name, bot.hasUnread]),
    [
      ['メインBot', true],
      ['社内資料Bot', false],
      ['日報Bot', false]
    ]
  )
  assert.equal(buildView(data, { ...chosen, bot: 'メインBot' }).unreadCount, 1)
  assert.equal(buildView(data, { ...chosen, bot: '社内資料Bot' }).unreadCount, 0)
  assert.equal(buildView(data, { ...chosen, bot: '日報Bot' }).unreadCount, 0)
})

test('i18n exposes Updates group, confirm-waiting badge, stopped note, and unread labels in ja, en and fr', async () => {
  const { t } = await import('../i18n')
  await inLanguage('ja', () => {
    assert.equal(t().updatesGroup, '確認・報告')
    assert.equal(t().panel.waitLine.update, 'から確認・報告があります')
    assert.equal(t().panel.confirmWaiting, '確認待ち')
    assert.equal(t().panel.confirmWaitingNote, 'Bot・ワーカーともに停止中')
    assert.equal(t().panel.waitLine.confirmWaiting, 'は確認待ちです')
    assert.match(t().panel.botTitle('メインBot', 1, 2, true), /未読あり/)
  })
  await inLanguage('en', () => {
    assert.equal(t().updatesGroup, 'Updates')
    assert.equal(t().panel.waitLine.update, 'shared an update')
    assert.equal(t().panel.confirmWaiting, 'Needs review')
    assert.equal(t().panel.confirmWaitingNote, 'Both bot and workers are stopped')
    assert.equal(t().panel.waitLine.confirmWaiting, 'awaits your review')
    assert.match(t().panel.botTitle('Main', 1, 2, true), /unread/)
  })
  await inLanguage('fr', () => {
    assert.equal(t().updatesGroup, 'Mises à jour')
    assert.equal(t().panel.waitLine.update, 'a partagé une mise à jour')
    assert.equal(t().panel.confirmWaiting, 'À vérifier')
    assert.equal(t().panel.confirmWaitingNote, 'Bot et workers à l’arrêt')
    assert.equal(t().panel.waitLine.confirmWaiting, 'attend ta vérification')
    assert.match(t().panel.botTitle('Main', 1, 2, true), /non lu/)
  })
})

test('mergeBoardUpdate preserves previous avatars when omitted and replaces them when sent', async () => {
  const { mergeBoardUpdate } = await import('./view')
  const prev = board([item({ number: 1 })], { Cofounder: 'data:image/svg+xml;base64,OLD' })
  const withoutAvatars = { ...board([item({ number: 2 })]) }
  delete (withoutAvatars as { avatars?: Record<string, string> }).avatars
  assert.deepEqual(mergeBoardUpdate(prev, withoutAvatars).avatars, prev.avatars)
  assert.deepEqual(mergeBoardUpdate(null, withoutAvatars).avatars, {})
  const withNew = board([item({ number: 2 })], { Cofounder: 'data:image/svg+xml;base64,NEW' })
  assert.deepEqual(mergeBoardUpdate(prev, withNew).avatars, withNew.avatars)
})
