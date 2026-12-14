import { assert, test } from 'orca/testing'
import {
  POLL_HIDDEN_MS,
  POLL_VISIBLE_MS,
  botEventScope,
  createPanelOpener,
  createPanelTracker,
  isBotAgentEvent,
  loadBoard,
  openChat,
  parseWorktreeChats,
  parseWorktreeSnapshot,
  prepareBoardUpdate
} from './worker'
import { DAY, NOW, inLanguage, item } from './test-fixtures'

const envelope = (result: unknown) => JSON.stringify({ ok: true, result })

test('reads every bot, follows cursors, reads worktree ps once, and names a bot that failed', async () => {
  const calls: string[][] = []
  const runner = async (args: string[]) => {
    calls.push(args)
    if (args[0] === 'worktree' && args[1] === 'ps')
      return envelope({
        worktrees: [
          {
            botHome: true,
            bot: 'Cofounder',
            worktreeId: 'folder:cofounder',
            unread: true,
            agents: [{ orcaSessionId: 'chat-1', state: 'done', activity: { unread: true } }]
          },
          {
            botHome: false,
            bot: 'Cofounder',
            worktreeId: 'wt:worker',
            unread: true,
            agents: [{ orcaSessionId: 'worker-1', state: 'done', activity: { unread: true } }]
          }
        ]
      })
    if (args[1] === 'list') return envelope({ bots: [{ name: 'Cofounder' }, { name: 'Broken' }, { name: 'Busy' }] })
    const bot = args[args.indexOf('--bot') + 1]
    if (bot === 'Broken') throw new Error('bot not found')
    if (bot === 'Busy') return envelope({ items: [], nextCursor: 'more' })
    if (!args.includes('--cursor'))
      return envelope({ items: [{ number: 1, status: 'needs_you', title: 'Un', createdAt: 1 }], nextCursor: 'c1' })
    return envelope({ items: [{ number: 2, status: 'done', title: 'Deux', createdAt: 2 }], nextCursor: null })
  }
  const board = await loadBoard(
    runner,
    async (names) => ({ [names[0]]: 'data:image/svg+xml;base64,AA' }),
    async () => []
  )
  assert.deepEqual(
    board.items.map((row) => [row.bot, row.number]),
    [['Cofounder', 1]]
  )
  assert.deepEqual(board.failures, [
    { bot: 'Broken', reason: 'bot not found' },
    { bot: 'Busy', reason: 'coupé à 500 cartes' }
  ])
  assert.deepEqual(board.avatars, { Cofounder: 'data:image/svg+xml;base64,AA' })
  assert.deepEqual(board.chats, {
    'chat-1': { bot: 'Cofounder', state: 'done', unread: true }
  })
  assert.equal(calls.filter((args) => args[0] === 'worktree' && args[1] === 'ps').length, 1)
  assert.ok(calls.every((args) => args.at(-1) === '--json'))
  assert.ok(
    calls.every(
      (args) =>
        (args[0] === 'worktree' && args[1] === 'ps') ||
        (['list', 'item'].includes(args[1]) && !['set', 'done', 'cancel', 'comment'].includes(args[2]))
    )
  )
})

test('loadBoard falls back cleanly when worktree ps fails, keeping items intact', async () => {
  const runner = async (args: string[]) => {
    if (args[0] === 'worktree' && args[1] === 'ps') throw new Error('worktree ps unavailable')
    if (args[1] === 'list') return envelope({ bots: [{ name: 'メインBot' }] })
    return envelope({
      items: [{ number: 10, status: 'in_progress', title: '作業中', createdAt: NOW, chat: { id: 'c1' } }],
      nextCursor: null
    })
  }
  const board = await loadBoard(runner, async () => ({}))
  assert.equal(board.chats, null)
  assert.equal(board.failures.length, 0)
  assert.deepEqual(
    board.items.map((row) => [row.number, row.status]),
    [[10, 'in_progress']]
  )
})

test('parseWorktreeChats extracts only botHome workspaces and requires worktree.unread for unread chats', () => {
  const chats = parseWorktreeChats({
    worktrees: [
      {
        botHome: true,
        bot: 'メインBot',
        unread: true,
        agents: [
          { orcaSessionId: 'orca_session_id:sess-1', state: 'done', activity: { unread: true } },
          { orcaSessionId: 'sess-2', state: 'working', activity: { unread: true } },
          { orcaSessionId: 'sess-3', state: 'done', activity: { unread: false } }
        ]
      },
      {
        botHome: true,
        bot: '社内資料Bot',
        unread: false,
        agents: [{ orcaSessionId: 'stale-home', state: 'done', activity: { unread: true } }]
      },
      {
        botHome: false,
        bot: 'メインBot',
        unread: true,
        agents: [{ orcaSessionId: 'worker-ignored', state: 'done', activity: { unread: true } }]
      }
    ]
  })
  assert.deepEqual(chats, {
    'sess-1': { bot: 'メインBot', state: 'done', unread: true },
    'sess-2': { bot: 'メインBot', state: 'working', unread: true },
    'sess-3': { bot: 'メインBot', state: 'done', unread: false },
    'stale-home': { bot: '社内資料Bot', state: 'done', unread: false }
  })
})

test('openChat focuses the chat directly via bot chats open --focus, and falls back to workspace.open on failure or missing chatId', async () => {
  const calls: string[][] = []
  const opened: string[] = []
  const open = async (id: string) => void opened.push(id)

  // 1. Direct focus when chatId and bot are present
  const directRunner = async (args: string[]) => {
    calls.push(args)
    return envelope({ opened: true })
  }
  assert.deepEqual(await openChat(directRunner, open, 'chat-42', 'メインBot'), { opened: true })
  assert.deepEqual(calls, [['bot', 'chats', 'open', 'chat-42', '--bot', 'メインBot', '--focus', '--json']])
  assert.deepEqual(opened, [])

  // 2. Fallback to agent list -> workspace.open when direct command fails
  calls.length = 0
  const fallbackAgentRunner = async (args: string[]) => {
    calls.push(args)
    if (args[0] === 'bot' && args[1] === 'chats') throw new Error('chat tab unavailable')
    if (args[0] === 'agent' && args[1] === 'list')
      return envelope({ agents: [{ orcaSessionId: 'chat-42', worktreeId: 'folder:main-bot' }] })
    return envelope({})
  }
  assert.deepEqual(await openChat(fallbackAgentRunner, open, 'chat-42', 'メインBot'), { opened: true })
  assert.deepEqual(opened, ['folder:main-bot'])

  // 3. Fallback to worktree ps botHome -> workspace.open when chatId is null
  opened.length = 0
  const fallbackBotHomeRunner = async (args: string[]) => {
    if (args[0] === 'worktree' && args[1] === 'ps')
      return envelope({
        worktrees: [{ botHome: true, bot: 'メインBot', worktreeId: 'folder:main-home', agents: [] }]
      })
    throw new Error(`unexpected call: ${args.join(' ')}`)
  }
  assert.deepEqual(await openChat(fallbackBotHomeRunner, open, null, 'メインBot'), { opened: true })
  assert.deepEqual(opened, ['folder:main-home'])
})

test("ties an item raised in a group's room to that group, and names the group's members", async () => {
  const runner = async (args: string[]) =>
    args[1] === 'list'
      ? envelope({
          bots: [
            { id: 'b1', name: 'Cofounder' },
            { id: 'b2', name: 'Release Manager' }
          ]
        })
      : envelope({
          items: [
            { number: 1, status: 'needs_you', title: 'Un', createdAt: 1, chat: { id: 'bot-group-member-1' } },
            { number: 2, status: 'needs_you', title: 'Deux', createdAt: 2, chat: { id: 'home' } }
          ]
        })
  const room = {
    id: 'g1',
    name: 'Dev Group',
    memberIds: ['b2', 'gone', 'b1'],
    workspaceId: 'w1',
    sessionIds: ['bot-group-member-1']
  }
  const empty = { ...room, id: 'g2', memberIds: ['gone'], sessionIds: [] }
  const board = await loadBoard(
    runner,
    async () => ({}),
    async () => [room, empty]
  )
  assert.deepEqual(board.groups, [{ id: 'g1', name: 'Dev Group', members: ['Release Manager', 'Cofounder'] }])
  assert.deepEqual(
    board.items.filter((row) => row.bot === 'Cofounder').map((row) => [row.number, row.groupId]),
    [
      [1, 'g1'],
      [2, null]
    ]
  )
})

test("a chat of a group's room opens the group's home, where Orca shows the room", async () => {
  const opened: string[] = []
  const room = { id: 'g1', name: 'Dev Group', memberIds: [], workspaceId: 'w1', sessionIds: ['bot-group-member-1'] }
  const runner = async () => envelope({ agents: [] })
  assert.deepEqual(
    await openChat(runner, async (id) => void opened.push(id), 'bot-group-member-1', undefined, [room]),
    {
      opened: true
    }
  )
  assert.deepEqual(opened, ['w1'])
  // its home deleted, the chat opens where Orca still lists it
  const listed = async () => envelope({ agents: [{ orcaSessionId: 'bot-group-member-1', worktreeId: 'w2' }] })
  const refuseHome = async (id: string) => {
    if (id === 'w1') throw new Error('workspace not found')
    opened.push(id)
  }
  assert.deepEqual(await openChat(listed, refuseHome, 'bot-group-member-1', undefined, [room]), { opened: true })
  assert.deepEqual(opened, ['w1', 'w2'])
})

test("opens the workspace that holds the item's chat, and says so when it is gone", async () => {
  const runner = async () =>
    envelope({ agents: [{ orcaSessionId: 'chat-1', worktreeId: 'folder:abc' }, { orcaSessionId: 'other' }] })
  const opened: string[] = []
  const open = async (id: string) => void opened.push(id)
  assert.deepEqual(await openChat(runner, open, 'chat-1'), { opened: true })
  assert.deepEqual(opened, ['folder:abc'])
  assert.deepEqual(await openChat(runner, open, 'gone'), {
    opened: false,
    reason: "Ce chat n'est plus ouvert dans Orca"
  })
})

test("a snooze kept here holds until its date and wins over Orca's earlier one; an ended one is ignored", async () => {
  const { withSnoozes, waitingOnYou } = await import('./worker')
  const board = {
    loadedAt: NOW,
    failures: [],
    groups: [],
    avatars: {},
    snoozedHere: [],
    chats: null,
    items: [item({ number: 1 }), item({ number: 2, snoozedUntil: NOW + DAY }), item({ number: 3 })]
  }
  const snoozed = withSnoozes(board, { '1': NOW + 2 * DAY, '2': NOW + 3 * DAY, '3': NOW - 1 }, NOW)
  assert.deepEqual(
    snoozed.items.map((row) => row.snoozedUntil),
    [NOW + 2 * DAY, NOW + 3 * DAY, null]
  )
  assert.deepEqual(snoozed.snoozedHere, [1, 2])
  assert.deepEqual(
    waitingOnYou(snoozed, NOW).map((row) => row.number),
    [3]
  )
  // the day comes: the item waits on you again
  assert.deepEqual(
    waitingOnYou(snoozed, NOW + 2 * DAY + 1).map((row) => row.number),
    [1, 3]
  )
})

test('the first read notifies nothing; later, one arrival names its bot and several are summed up', async () => {
  const { arrivals, notificationOf, attentionLine } = await import('./worker')
  const a = item({ number: 1, bot: 'Cofounder', title: 'Choisir' })
  const b = item({ number: 2, bot: 'Release Manager' })
  assert.deepEqual(arrivals(null, [a]), [])
  assert.deepEqual(arrivals(new Map([[1, 'Cofounder']]), [a, b]), [b])
  assert.deepEqual(notificationOf([a]), { title: 'Cofounder a besoin de toi', body: '1 Choisir' })
  assert.deepEqual(notificationOf([a, b]), {
    title: "2 nouvelles cartes t'attendent",
    body: 'Cofounder, Release Manager'
  })
  assert.equal(notificationOf([]), null)
  assert.deepEqual(attentionLine([a, b]), {
    text: 'Bots 2',
    tone: 'warning',
    tooltip: "Bot Inbox : 2 cartes t'attendent chez 2 bots"
  })
  assert.equal(attentionLine([]).tone, 'neutral')
})

test('an unreadable bot keeps its items known, so its answer is no flood, and the count says it is a floor', async () => {
  const { nextKnown, arrivals, attentionLine } = await import('./worker')
  const a = item({ number: 1, bot: 'Cofounder' })
  const b = item({ number: 2, bot: 'Broken' })
  const known = nextKnown(
    new Map([
      [1, 'Cofounder'],
      [2, 'Broken']
    ]),
    [a],
    ['Broken']
  )
  assert.deepEqual([...known.keys()], [1, 2])
  assert.deepEqual(arrivals(known, [a, b]), [])
  assert.deepEqual(attentionLine([a], ['Broken']), {
    text: 'Bots 1+',
    tone: 'warning',
    tooltip: "Bot Inbox : 1 carte t'attend\nBroken illisible"
  })
})

test('on an English machine the status bar and notifications speak English', async () => {
  const { attentionLine, notificationOf, failedLine } = await import('./worker')
  await inLanguage('en', async () => {
    const a = item({ number: 1, bot: 'Cofounder', title: 'Pick' })
    const b = item({ number: 2, bot: 'Release Manager' })
    assert.deepEqual(attentionLine([a, b], ['Broken']), {
      text: 'Bots 2+',
      tone: 'warning',
      tooltip: 'Bot Inbox: 2 items need you across 2 bots\nBroken unreadable'
    })
    assert.equal(attentionLine([a]).tooltip, 'Bot Inbox: 1 item needs you')
    assert.equal(attentionLine([]).tooltip, 'Bot Inbox: nothing needs you')
    assert.equal(failedLine('timeout').tooltip, 'Bot Inbox: could not read the bots (timeout)')
    assert.deepEqual(notificationOf([a]), { title: 'Cofounder needs you', body: '1 Pick' })
    assert.equal(notificationOf([a, b])?.title, '2 new items need you')
  })
})

test('on a Japanese machine the status bar and notifications speak Japanese', async () => {
  const { attentionLine, notificationOf, failedLine } = await import('./worker')
  await inLanguage('ja', async () => {
    const a = item({ number: 1, bot: 'メインBot', title: '方針確認', questionId: 'e1' })
    const b = item({ number: 2, bot: '日報作成Bot' })
    assert.deepEqual(attentionLine([a, b], ['Broken']), {
      text: 'Bots 2+',
      tone: 'warning',
      tooltip: 'Bot Inbox: 要対応 2件（2つのBot）\nBrokenを読み取れません'
    })
    assert.equal(attentionLine([a]).tooltip, 'Bot Inbox: 要対応 1件')
    assert.equal(attentionLine([]).tooltip, 'Bot Inbox: 対応待ちはありません')
    assert.equal(failedLine('timeout').tooltip, 'Bot Inbox: Botを読み取れませんでした（timeout）')
    assert.deepEqual(notificationOf([a]), { title: 'メインBotが回答を待っています', body: '1 方針確認' })
    assert.equal(notificationOf([a, b])?.title, '新しく2件の要対応があります')
  })
})

test('waitingOnYou includes decision needs_you, decision-less needs_you, and confirm-waiting items and drops snoozed or working', async () => {
  const { waitingOnYou } = await import('./worker')
  const board = {
    loadedAt: NOW,
    failures: [],
    avatars: {},
    snoozedHere: [],
    groups: [],
    chats: {
      'c-done': { bot: 'メインBot', state: 'done', unread: false },
      'c-working': { bot: 'メインBot', state: 'working', unread: false }
    },
    items: [
      item({ number: 1, bot: 'メインBot', status: 'needs_you', hasDecisions: true }),
      item({ number: 5, bot: 'メインBot', status: 'needs_you', hasDecisions: false }),
      item({ number: 2, bot: 'メインBot', status: 'in_progress', chatId: 'c-done' }),
      item({ number: 3, bot: 'メインBot', status: 'in_progress', chatId: 'c-working' }),
      item({ number: 4, bot: 'メインBot', status: 'in_progress', chatId: 'c-done', snoozedUntil: NOW + DAY })
    ]
  }
  assert.deepEqual(
    waitingOnYou(board, NOW).map((row) => row.number),
    [1, 5, 2]
  )
})

test("a paired server's bots are read on that server, this computer's bots here", async () => {
  const calls: string[][] = []
  const runner = async (args: string[]) => {
    calls.push(args)
    if (args[1] === 'list')
      return envelope({
        bots: [{ name: 'Local' }, { name: 'Reviewer', server: { name: 'build-mac', on: 'build-mac' } }],
        unreachable: []
      })
    const bot = args[args.indexOf('--bot') + 1]
    const remote = args.includes('--environment')
    // as Orca answers: a server's bot is unknown to the other computer
    if ((bot === 'Reviewer') !== remote) throw new Error(`No bot named ${bot}`)
    return envelope({ items: [{ number: bot === 'Reviewer' ? 76 : 3, status: 'needs_you', title: 'T', createdAt: 1 }] })
  }
  const board = await loadBoard(
    runner,
    async () => ({}),
    async () => []
  )
  assert.deepEqual(board.failures, [])
  assert.deepEqual(
    board.items.map((row) => [row.bot, row.number]),
    [
      ['Local', 3],
      ['Reviewer', 76]
    ]
  )
  assert.deepEqual(board.servers, { Reviewer: 'build-mac' })
  const list = calls.find((args) => args.includes('Reviewer'))!
  assert.deepEqual(list.slice(-3), ['--environment', 'build-mac', '--json'])
  assert.ok(!calls.find((args) => args.includes('Local'))!.includes('--environment'))
  assert.ok(!calls[0]!.includes('--environment'))
})

test('an item, a chat or a bot of the last read names the server to ask', async () => {
  const { environmentOf } = await import('./worker')
  const board = {
    loadedAt: NOW,
    failures: [],
    avatars: {},
    snoozedHere: [],
    groups: [],
    chats: null,
    servers: { Reviewer: 'build-mac' },
    items: [
      item({ number: 76, bot: 'Reviewer', chatId: 'chat-mac' }),
      item({ number: 3, bot: 'Local', chatId: 'chat-here' })
    ]
  }
  assert.equal(environmentOf(board, { number: 76 }), 'build-mac')
  assert.equal(environmentOf(board, { number: 3 }), null)
  assert.equal(environmentOf(board, { chatId: 'chat-mac' }), 'build-mac')
  assert.equal(environmentOf(board, { chatId: 'chat-here' }), null)
  // the panel's bot name wins over a number two servers could share
  assert.equal(environmentOf(board, { bot: 'Reviewer', number: 3 }), 'build-mac')
  assert.equal(environmentOf(board, { number: 999 }), null)
  assert.equal(environmentOf(null, { number: 76 }), null)
})

test("an item of a paired server's bot is shown on that server", async () => {
  const { showItem } = await import('./worker')
  const calls: string[][] = []
  const runner = async (args: string[]) => {
    calls.push(args)
    return envelope({
      item: { number: 76, status: 'needs_you', title: 'T', owner: { name: 'Reviewer' }, question: { eventId: 'e7' } }
    })
  }
  await showItem(runner, 76, 'build-mac')
  assert.deepEqual(calls[0], ['bot', 'item', 'show', '76', '--environment', 'build-mac', '--json'])
})

test("a paired server's chat is found on that server and opened here, a Git worktree by this Orca's id for it", async () => {
  const calls: string[][] = []
  const runner = async (args: string[]) => {
    calls.push(args)
    return envelope({
      agents: [
        { orcaSessionId: 'bot-chat', worktreeId: 'folder:4034f436' },
        { orcaSessionId: 'worker-chat', worktreeId: 'repo-1::/Users/alice/projects/demo-app' }
      ]
    })
  }
  const opened: string[] = []
  const open = async (id: string) => void opened.push(id)
  const list = async () => [
    {
      id: 'identity:local|repo-9::/Users/alice/projects/demo-app',
      path: '/Users/alice/projects/demo-app',
      hostId: 'local'
    },
    {
      id: 'identity:runtime:470a|repo-1::/Users/alice/projects/demo-app',
      path: '/Users/alice/projects/demo-app',
      hostId: 'runtime:470a'
    }
  ]
  assert.deepEqual(await openChat(runner, open, 'bot-chat', undefined, [], 'build-mac', list), { opened: true })
  assert.deepEqual(calls[0], ['agent', 'list', '--environment', 'build-mac', '--json'])
  assert.deepEqual(await openChat(runner, open, 'worker-chat', undefined, [], 'build-mac', list), { opened: true })
  assert.deepEqual(opened, ['folder:4034f436', 'identity:runtime:470a|repo-1::/Users/alice/projects/demo-app'])
  // a worktree this Orca does not list is tried by the server's own id
  opened.length = 0
  await openChat(runner, open, 'worker-chat', undefined, [], 'build-mac', async () => [])
  assert.deepEqual(opened, ['repo-1::/Users/alice/projects/demo-app'])
})

test('loadBoard attaches bot ids and openItemInHome opens the native Home item deep link', async () => {
  const { openItemInHome } = await import('./worker')
  const runner = async (args: string[]) => {
    if (args[0] === 'bot' && args[1] === 'list')
      return envelope({ bots: [{ id: 'bot-uuid-1', name: 'MainBot' }], unreachable: [] })
    if (args[0] === 'worktree') return envelope({ worktrees: [] })
    return envelope({
      items: [{ number: 93, status: 'needs_you', title: 'Check', createdAt: NOW - DAY }]
    })
  }
  const board = await loadBoard(
    runner,
    async () => ({}),
    async () => []
  )
  assert.equal(board.items[0]!.botId, 'bot-uuid-1')
  assert.deepEqual(board.botIds, { MainBot: 'bot-uuid-1' })

  const urls: string[] = []
  const opened = await openItemInHome(board, { number: 93, bot: 'MainBot' }, async (url) => {
    urls.push(url)
    return { opened: true }
  })
  assert.deepEqual(opened, { opened: true })
  assert.deepEqual(urls, ['orca://bot/bot-uuid-1?botItem=93'])

  const explicit = await openItemInHome(null, { number: 12, botId: 'bot-direct' }, async (url) => {
    urls.push(url)
    return { opened: true }
  })
  assert.deepEqual(explicit, { opened: true })
  assert.equal(urls[1], 'orca://bot/bot-direct?botItem=12')

  const missing = await openItemInHome(null, { number: 12, bot: 'Unknown' }, async () => ({ opened: true }))
  assert.equal(missing.opened, false)
})

test('isBotAgentEvent filters out unrelated worktrees while matching bot homes, bot worker worktrees, groups, and chats', () => {
  const snapshot = parseWorktreeSnapshot({
    worktrees: [
      {
        botHome: true,
        bot: 'メインBot',
        worktreeId: 'folder:bot-home-1',
        identity: { key: 'wt2:local:bot-home-1' },
        unread: false,
        agents: [{ orcaSessionId: 'orca_session_id:chat-home-1', state: 'done', activity: { unread: false } }]
      },
      {
        botHome: false,
        bot: 'メインBot',
        worktreeId: 'repo::/tmp/worker-wt',
        unread: false,
        agents: [{ orcaSessionId: 'orca_session_id:worker-sess-1', state: 'working', activity: { unread: false } }]
      },
      {
        botHome: false,
        worktreeId: 'repo::/tmp/unrelated',
        unread: false,
        agents: [{ orcaSessionId: 'orca_session_id:unrelated-sess-1', state: 'working', activity: { unread: false } }]
      }
    ]
  })
  const scope = botEventScope(
    snapshot.botWorkspaces,
    {
      chats: snapshot.chats,
      items: [item({ number: 1, chatId: 'chat:item-chat-9' })]
    },
    [{ id: 'g1', name: 'Team', memberIds: ['b1'], workspaceId: 'folder:group-home', sessionIds: ['group-sess-1'] }],
    snapshot.botSessions
  )
  assert.equal(isBotAgentEvent({ workspaceId: 'folder:bot-home-1' }, null), false)
  assert.equal(isBotAgentEvent({ workspaceId: 'folder:bot-home-1' }, scope), true)
  assert.equal(isBotAgentEvent({ workspaceId: 'identity:local|folder:bot-home-1' }, scope), true)
  assert.equal(isBotAgentEvent({ workspaceId: null, workspaceListId: 'wt2:local:bot-home-1' }, scope), true)
  assert.equal(isBotAgentEvent({ workspaceId: 'repo::/tmp/worker-wt', sessionId: 'worker-sess-1' }, scope), true)
  assert.equal(isBotAgentEvent({ workspaceId: null, sessionId: 'worker-sess-1' }, scope), true)
  assert.equal(isBotAgentEvent({ workspaceId: 'folder:group-home' }, scope), true)
  assert.equal(isBotAgentEvent({ workspaceId: null, sessionId: 'orca_session_id:chat-home-1' }, scope), true)
  assert.equal(isBotAgentEvent({ workspaceId: null, sessionId: 'item-chat-9' }, scope), true)
  assert.equal(isBotAgentEvent({ workspaceId: null, sessionId: 'group-sess-1' }, scope), true)
  // unrelated worktrees and sessions are ignored
  assert.equal(isBotAgentEvent({ workspaceId: 'repo::/tmp/unrelated', sessionId: 'unrelated-sess-1' }, scope), false)
  assert.equal(isBotAgentEvent({ workspaceId: 'repo::/tmp/unrelated' }, scope), false)
  assert.equal(isBotAgentEvent({ workspaceId: null }, scope), false)
})

test('loadBoard fetches every bot concurrently instead of batching by 3', async () => {
  const bots = Array.from({ length: 6 }, (_, i) => ({ id: `b${i}`, name: `Bot${i}` }))
  let inFlight = 0
  let maxInFlight = 0
  const runner = async (args: string[]) => {
    if (args[0] === 'bot' && args[1] === 'list') return envelope({ bots })
    if (args[0] === 'worktree') return envelope({ worktrees: [] })
    inFlight++
    maxInFlight = Math.max(maxInFlight, inFlight)
    await new Promise((resolve) => setTimeout(resolve, 15))
    inFlight--
    return envelope({ items: [], nextCursor: null })
  }
  await loadBoard(
    runner,
    async () => ({}),
    async () => []
  )
  assert.equal(maxInFlight, 6)
})

test('createPanelTracker switches between active and idle poll intervals and expires stale presence', () => {
  const tracker = createPanelTracker(10_000)
  assert.equal(tracker.pollIntervalMs(0), POLL_HIDDEN_MS)
  assert.equal(tracker.setVisible('p1', true, 1_000), true)
  assert.equal(tracker.pollIntervalMs(2_000), POLL_VISIBLE_MS)
  assert.equal(tracker.setVisible('p2', true, 3_000), true)
  assert.equal(tracker.setVisible('p1', false, 4_000), true)
  assert.equal(tracker.pollIntervalMs(5_000), POLL_VISIBLE_MS)
  assert.equal(tracker.setVisible('p2', false, 6_000), false)
  assert.equal(tracker.pollIntervalMs(6_000), POLL_HIDDEN_MS)
  // expires automatically if a panel vanishes without sending visible: false
  tracker.setVisible('p3', true, 10_000)
  assert.equal(tracker.pollIntervalMs(15_000), POLL_VISIBLE_MS)
  assert.equal(tracker.pollIntervalMs(20_001), POLL_HIDDEN_MS)
})

test('createPanelOpener resolves pluginKey once and retries resolution only when open fails', async () => {
  const calls: string[][] = []
  let failOpen = false
  const openPanel = createPanelOpener(async (args) => {
    calls.push(args)
    if (args[0] === 'plugin' && args[1] === 'list') return envelope({ plugins: [{ pluginKey: 'local.bot-inbox' }] })
    if (args[0] === 'plugin' && args[1] === 'open' && failOpen) {
      failOpen = false
      throw new Error('stale key')
    }
    return envelope({ opened: true })
  })
  await openPanel()
  await openPanel()
  await openPanel()
  assert.equal(calls.filter((args) => args[1] === 'list').length, 1)
  assert.equal(calls.filter((args) => args[1] === 'open').length, 3)

  failOpen = true
  await openPanel()
  assert.equal(calls.filter((args) => args[1] === 'list').length, 2)
  assert.equal(calls.filter((args) => args[1] === 'open').length, 5)
})

test('prepareBoardUpdate omits unchanged avatars and includes them again when changed', () => {
  const board = {
    loadedAt: NOW,
    failures: [],
    groups: [],
    avatars: { MainBot: 'data:image/svg+xml;base64,AAA' },
    snoozedHere: [],
    chats: null,
    items: []
  }
  const first = prepareBoardUpdate(board, null)
  assert.deepEqual(first.update.avatars, board.avatars)
  const second = prepareBoardUpdate({ ...board, loadedAt: NOW + 1_000 }, first.avatarsFingerprint)
  assert.equal('avatars' in second.update, false)
  const changed = prepareBoardUpdate(
    { ...board, avatars: { MainBot: 'data:image/svg+xml;base64,BBB' } },
    second.avatarsFingerprint
  )
  assert.deepEqual(changed.update.avatars, { MainBot: 'data:image/svg+xml;base64,BBB' })
})

test('activateWorker serves cached board immediately (SWR), skips unrelated events and post-open reads, omits unchanged avatars, and removes item.answer', async () => {
  const { activateWorker } = await import('./worker')
  const handlers = new Map<string, (input: unknown, ctx: unknown) => unknown>()
  const events = new Map<string, (payload: unknown) => void>()
  const posted: { event: string; payload: unknown }[] = []
  let title = 'First'
  let listCalls = 0
  let avatarCalls = 0
  const runner = async (args: string[]) => {
    if (args[0] === 'bot' && args[1] === 'list') {
      listCalls++
      return envelope({ bots: [{ id: 'bot-1', name: 'MainBot' }] })
    }
    if (args[0] === 'worktree') {
      return envelope({
        worktrees: [
          {
            botHome: true,
            bot: 'MainBot',
            worktreeId: 'folder:bot-home',
            unread: false,
            agents: [{ orcaSessionId: 'chat-home', state: 'done', activity: { unread: false } }]
          }
        ]
      })
    }
    if (args[0] === 'bot' && args[1] === 'chats' && args[2] === 'open') return envelope({ opened: true })
    return envelope({
      items: [{ number: 10, status: 'needs_you', title, createdAt: NOW - DAY, chat: { id: 'chat-home' } }],
      nextCursor: null
    })
  }
  const fakeOrca = {
    api: { major: 1, minor: 10 },
    commands: { register: () => ({ dispose() {} }) },
    events: {
      on: (name: string, fn: (payload: unknown) => void) => {
        events.set(name, fn)
        return { dispose() {} }
      }
    },
    hooks: { on: () => ({ dispose() {} }) },
    host: { call: async () => ({ ok: true, workspaces: [] }), has: () => true },
    panels: {
      handle: (name: string, fn: (input: unknown, ctx: unknown) => unknown) => {
        handlers.set(name, fn)
        return { dispose() {} }
      },
      post: (event: string, payload: unknown) => {
        posted.push({ event, payload })
      }
    },
    storage: { get: async () => null, set: async () => {}, delete: async () => {}, keys: async () => [] },
    settings: { get: async () => 'en', set: async () => {}, onDidChange: () => ({ dispose() {} }) },
    secrets: { get: async () => null, set: async () => {}, delete: async () => {} },
    grantedCapabilities: [],
    log: () => {}
  } as unknown as Parameters<typeof activateWorker>[0]

  const worker = activateWorker(fakeOrca, {
    runner,
    avatars: async () => {
      avatarCalls++
      return { MainBot: 'data:image/svg+xml;base64,ICON' }
    },
    groups: async () => [],
    openUrl: async () => ({ opened: true }),
    settleMs: 15,
    freshMs: 0
  })

  try {
    // wait for initial read
    await new Promise((resolve) => setTimeout(resolve, 30))
    assert.equal(listCalls, 1)
    assert.equal(avatarCalls, 1)
    assert.equal(handlers.has('item.answer'), false)
    assert.equal(posted.length, 1)
    assert.deepEqual((posted[0]!.payload as { avatars?: Record<string, string> }).avatars, {
      MainBot: 'data:image/svg+xml;base64,ICON'
    })

    // stale-while-revalidate: returns cached board immediately and refreshes in background
    title = 'Second'
    const ctx = { panel: { id: 'panel-1', surface: 'panel', contributionId: 'bot-inbox' } }
    const immediate = (await handlers.get('board.load')!({ force: false }, ctx)) as { items: { title: string }[] }
    assert.equal(immediate.items[0]!.title, 'First')
    await new Promise((resolve) => setTimeout(resolve, 30))
    assert.equal(listCalls, 2)
    // avatars were cached on worker AND omitted on second board.changed post
    assert.equal(avatarCalls, 1)
    assert.equal(posted.length, 2)
    assert.equal('avatars' in (posted[1]!.payload as Record<string, unknown>), false)
    assert.equal((posted[1]!.payload as { items: { title: string }[] }).items[0]!.title, 'Second')

    // unrelated agent.status.changed triggers no read
    events.get('agent.status.changed')!({
      workspaceId: 'repo::/tmp/other',
      state: 'done',
      paneKey: 'p',
      receivedAt: NOW
    })
    await new Promise((resolve) => setTimeout(resolve, 35))
    assert.equal(listCalls, 2)

    // bot home agent.status.changed triggers a read after settleMs
    events.get('agent.status.changed')!({
      workspaceId: 'folder:bot-home',
      state: 'done',
      paneKey: 'p',
      receivedAt: NOW
    })
    await new Promise((resolve) => setTimeout(resolve, 35))
    assert.equal(listCalls, 3)

    // item.open and chat.open do NOT schedule follow-up board reads
    await handlers.get('item.open')!({ number: 10, bot: 'MainBot', botId: 'bot-1' }, ctx)
    await handlers.get('chat.open')!({ chatId: 'chat-home', bot: 'MainBot' }, ctx)
    await new Promise((resolve) => setTimeout(resolve, 35))
    assert.equal(listCalls, 3)

    // returning to panel (panel.visibility false -> true) refreshes immediately
    await handlers.get('panel.visibility')!({ visible: false }, ctx)
    await handlers.get('panel.visibility')!({ visible: true }, ctx)
    await new Promise((resolve) => setTimeout(resolve, 30))
    assert.equal(listCalls, 4)

    // heartbeat (already visible -> visible) does NOT trigger an extra read
    await handlers.get('panel.visibility')!({ visible: true }, ctx)
    await new Promise((resolve) => setTimeout(resolve, 30))
    assert.equal(listCalls, 4)
  } finally {
    worker.dispose()
  }
})
