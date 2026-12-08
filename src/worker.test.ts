import { assert, test } from 'orca/testing'
import { loadBoard, openChat, parseWorktreeChats } from './worker'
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

test('an answer goes to the chat that owns the item, only while the item still waits on you', async () => {
  const { answerItem } = await import('./worker')
  const calls: string[][] = []
  let status = 'needs_you'
  const runner = async (args: string[]) => {
    calls.push(args)
    if (args[0] === 'bot')
      return envelope({
        item: {
          number: 62,
          status,
          title: 'Jeton Sentry',
          owner: { name: 'Security Officer' },
          question: { eventId: 'e1066' }
        }
      })
    return envelope({ sent: true })
  }
  assert.deepEqual(await answerItem(runner, 62, [{ question: 'Tu les changes ?', reply: '  Oui\u0007 ' }]), {
    sent: true,
    question: 'e1066'
  })
  const send = calls.find((args) => args[0] === 'orchestration')!
  assert.deepEqual(send.slice(0, 10), [
    'orchestration',
    'send',
    '--from',
    'plugin:bot-inbox',
    '--to',
    'bot:Security Officer',
    '--type',
    'status',
    '--item',
    '62'
  ])
  assert.match(send[send.indexOf('--body') + 1]!, /Question : Tu les changes \?\nRéponse : Oui\n/)
  calls.length = 0
  status = 'done'
  assert.deepEqual(await answerItem(runner, 62, [{ question: 'Q', reply: 'Oui' }]), {
    sent: false,
    reason: "La carte n'attend plus ta réponse"
  })
  assert.ok(calls.every((args) => args[0] !== 'orchestration'))
  assert.deepEqual(await answerItem(runner, 62, [{ question: 'Q', reply: '   ' }]), {
    sent: false,
    reason: 'Choisis ou écris une réponse'
  })
})

test('a question already answered from here is not answered twice, and a new question can be', async () => {
  const { answerItem } = await import('./worker')
  let question = 'e1066'
  const runner = async (args: string[]) =>
    args[0] === 'bot'
      ? envelope({
          item: { status: 'needs_you', title: 'T', owner: { name: 'Cofounder' }, question: { eventId: question } }
        })
      : envelope({ sent: true })
  assert.deepEqual(await answerItem(runner, 5, [{ question: 'Q', reply: 'Oui' }], 'e1066'), {
    sent: false,
    reason: "Tu as déjà répondu ; Cofounder ne l'a pas encore lu"
  })
  question = 'e2000'
  assert.equal((await answerItem(runner, 5, [{ question: 'Q', reply: 'Oui' }], 'e1066')).sent, true)
})

test('an answered card waits on its bot until the bot asks something else or moves it', async () => {
  const { withAnswers, waitingOnYou } = await import('./worker')
  const at = NOW - 60_000
  const board = {
    loadedAt: NOW,
    failures: [],
    groups: [],
    avatars: {},
    snoozedHere: [],
    chats: null,
    items: [
      item({ number: 1, questionId: 'e1' }),
      item({ number: 2, questionId: 'e9' }),
      item({ number: 3, questionId: 'e3' })
    ]
  }
  const shown = withAnswers(board, { '1': { question: 'e1', at }, '2': { question: 'e2', at } })
  assert.deepEqual(
    shown.items.map((row) => [row.number, row.status, row.answeredAt]),
    [
      [1, 'waiting', at],
      [2, 'needs_you', null],
      [3, 'needs_you', null]
    ]
  )
  assert.match(shown.items[0]!.waitsOn!, /^que Cofounder lise ta réponse, envoyée à/)
  assert.deepEqual(
    waitingOnYou(shown, NOW).map((row) => row.number),
    [2, 3]
  )
})

test('on an English machine the bot gets its answer in English, and the status bar and notifications speak it', async () => {
  const { answerBody, answerItem, attentionLine, notificationOf, failedLine } = await import('./worker')
  await inLanguage('en', async () => {
    assert.equal(
      answerBody(62, 'Sentry token', [{ question: 'Rotate them?', reply: 'Yes' }]),
      [
        'Answer from your owner to item 62 "Sentry token", sent from the Bot Inbox panel.',
        '',
        'Question: Rotate them?\nAnswer: Yes',
        '',
        'Carry on accordingly, then reply in this chat or update item 62 with orca bot item comment or set.'
      ].join('\n')
    )
    assert.match(
      answerBody(5, 'T', [
        { question: 'A?', reply: 'x' },
        { question: 'B?', reply: 'y' }
      ]),
      /\n- A\?\n {2}Answer: x\n- B\?\n {2}Answer: y\n/
    )
    const calls: string[][] = []
    const runner = async (args: string[]) => {
      calls.push(args)
      return args[0] === 'bot'
        ? envelope({
            item: { status: 'needs_you', title: 'T', owner: { name: 'Cofounder' }, question: { eventId: 'e1' } }
          })
        : envelope({ sent: true })
    }
    await answerItem(runner, 5, [{ question: 'Q', reply: 'Yes' }])
    const send = calls.find((args) => args[0] === 'orchestration')!
    assert.equal(send[send.indexOf('--subject') + 1], 'Your answer to item 5')
    assert.deepEqual(await answerItem(runner, 5, [{ question: 'Q', reply: ' ' }]), {
      sent: false,
      reason: 'Pick or write an answer'
    })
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

test('on a Japanese machine the bot gets its answer in Japanese, and the status bar and notifications speak it', async () => {
  const { answerBody, answerItem, attentionLine, notificationOf, failedLine, withAnswers } = await import('./worker')
  await inLanguage('ja', async () => {
    assert.equal(
      answerBody(62, 'Sentryトークン', [{ question: '更新しますか？', reply: 'はい' }]),
      [
        'Bot Inboxパネルから送信された、項目 62「Sentryトークン」に対するオーナーの回答です。',
        '',
        '質問: 更新しますか？\n回答: はい',
        '',
        'この回答に沿って作業を続け、このチャットで返信するか、orca bot item comment または set で項目 62 を更新してください。'
      ].join('\n')
    )
    const calls: string[][] = []
    const runner = async (args: string[]) => {
      calls.push(args)
      return args[0] === 'bot'
        ? envelope({
            item: { status: 'needs_you', title: 'T', owner: { name: 'メインBot' }, question: { eventId: 'e1' } }
          })
        : envelope({ sent: true })
    }
    await answerItem(runner, 5, [{ question: '確認', reply: '進めて' }])
    const send = calls.find((args) => args[0] === 'orchestration')!
    assert.equal(send[send.indexOf('--subject') + 1], '項目 5 への回答')
    assert.deepEqual(await answerItem(runner, 5, [{ question: '確認', reply: ' ' }]), {
      sent: false,
      reason: '回答を選択または入力してください'
    })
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
    const answered = withAnswers(
      { loadedAt: NOW, failures: [], avatars: {}, snoozedHere: [], chats: null, groups: [], items: [a] },
      { '1': { question: 'e1', at: NOW - 60_000 } }
    )
    assert.match(answered.items[0]!.waitsOn!, /に送信した回答をメインBotが確認するのを待っています$/)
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

test("an item of a paired server's bot is shown and answered on that server", async () => {
  const { answerItem, showItem } = await import('./worker')
  const calls: string[][] = []
  const runner = async (args: string[]) => {
    calls.push(args)
    if (args[0] === 'bot')
      return envelope({
        item: { number: 76, status: 'needs_you', title: 'T', owner: { name: 'Reviewer' }, question: { eventId: 'e7' } }
      })
    return envelope({ sent: true })
  }
  await showItem(runner, 76, 'build-mac')
  assert.deepEqual(calls[0], ['bot', 'item', 'show', '76', '--environment', 'build-mac', '--json'])
  calls.length = 0
  assert.deepEqual(await answerItem(runner, 76, [{ question: 'Q', reply: 'Oui' }], null, 'build-mac'), {
    sent: true,
    question: 'e7'
  })
  assert.deepEqual(calls[0], ['bot', 'item', 'show', '76', '--environment', 'build-mac', '--json'])
  const send = calls.find((args) => args[0] === 'orchestration')!
  assert.equal(send[send.indexOf('--to') + 1], 'bot:Reviewer')
  assert.deepEqual(send.slice(-3), ['--environment', 'build-mac', '--json'])
  // this computer's bot: no --environment, as before
  calls.length = 0
  await answerItem(runner, 76, [{ question: 'Q', reply: 'Oui' }])
  assert.ok(calls.every((args) => !args.includes('--environment')))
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
