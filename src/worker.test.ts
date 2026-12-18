import { assert, test } from 'orca/testing'
import { loadBoard, openChat } from './worker'
import { DAY, NOW, inLanguage, item } from './test-fixtures'

const envelope = (result: unknown) => JSON.stringify({ ok: true, result })

test('reads every bot, follows cursors, and names a bot that failed', async () => {
  const calls: string[][] = []
  const runner = async (args: string[]) => {
    calls.push(args)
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
  assert.ok(calls.every((args) => args.at(-1) === '--json'))
  assert.ok(
    calls.every((args) => ['list', 'item'].includes(args[1]) && !['set', 'done', 'cancel', 'comment'].includes(args[2]))
  )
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
  assert.deepEqual(await openChat(runner, async (id) => void opened.push(id), 'bot-group-member-1', [room]), {
    opened: true
  })
  assert.deepEqual(opened, ['w1'])
  // its home deleted, the chat opens where Orca still lists it
  const listed = async () => envelope({ agents: [{ orcaSessionId: 'bot-group-member-1', worktreeId: 'w2' }] })
  const refuseHome = async (id: string) => {
    if (id === 'w1') throw new Error('workspace not found')
    opened.push(id)
  }
  assert.deepEqual(await openChat(listed, refuseHome, 'bot-group-member-1', [room]), { opened: true })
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

test('on a Korean machine the bot gets its answer in Korean, and the status bar and notifications speak it', async () => {
  const { answerBody, answerItem, attentionLine, notificationOf, failedLine, withAnswers } = await import('./worker')
  await inLanguage('ko', async () => {
    assert.equal(
      answerBody(62, 'Sentry token', [{ question: '교체할까요?', reply: '네' }]),
      [
        '항목 62 「Sentry token」에 대한 소유자의 답변입니다. 봇 받은편지함 패널에서 보냈습니다.',
        '',
        '질문: 교체할까요?\n답변: 네',
        '',
        '답변에 따라 진행한 뒤 이 채팅에 회신하거나 orca bot item comment 또는 set 명령으로 62번 항목을 업데이트하세요.'
      ].join('\n')
    )
    const waitingBoard = withAnswers(
      {
        loadedAt: NOW,
        failures: [],
        groups: [],
        avatars: {},
        snoozedHere: [],
        items: [item({ number: 1, bot: '매니저', questionId: 'e1' })]
      },
      { '1': { question: 'e1', at: NOW - 60_000 } }
    )
    assert.match(waitingBoard.items[0]!.waitsOn!, /^매니저의 내 답변 확인 \(.+ 전송\)$/)
    assert.match(
      answerBody(5, 'T', [
        { question: 'A?', reply: 'x' },
        { question: 'B?', reply: 'y' }
      ]),
      /\n- A\?\n {2}답변: x\n- B\?\n {2}답변: y\n/
    )
    const calls: string[][] = []
    const runner = async (args: string[]) => {
      calls.push(args)
      return args[0] === 'bot'
        ? envelope({
            item: { status: 'needs_you', title: 'T', owner: { name: '매니저' }, question: { eventId: 'e1' } }
          })
        : envelope({ sent: true })
    }
    await answerItem(runner, 5, [{ question: 'Q', reply: '네' }])
    const send = calls.find((args) => args[0] === 'orchestration')!
    assert.equal(send[send.indexOf('--subject') + 1], '항목 5에 대한 답변')
    assert.deepEqual(await answerItem(runner, 5, [{ question: 'Q', reply: ' ' }]), {
      sent: false,
      reason: '답변을 선택하거나 입력하세요.'
    })
    const a = item({ number: 1, bot: '매니저', title: 'Pick' })
    const b = item({ number: 2, bot: 'QA' })
    assert.deepEqual(attentionLine([a, b], ['Broken']), {
      text: 'Bots 2+',
      tone: 'warning',
      tooltip: '봇 받은편지함 · 답변이 필요한 항목 2개 · 봇 2개\n읽지 못한 봇: Broken'
    })
    assert.equal(attentionLine([a]).tooltip, '봇 받은편지함 · 답변이 필요한 항목 1개')
    assert.equal(attentionLine([]).tooltip, '봇 받은편지함 · 답변할 항목 없음')
    assert.equal(failedLine('timeout').tooltip, '봇 받은편지함 · 봇을 읽지 못했습니다 (timeout)')
    assert.deepEqual(notificationOf([a]), { title: '매니저에게 답변이 필요합니다', body: '1 Pick' })
    assert.equal(notificationOf([a, b])?.title, '답변할 새 항목 2개')
  })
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
  assert.deepEqual(await openChat(runner, open, 'bot-chat', [], 'build-mac', list), { opened: true })
  assert.deepEqual(calls[0], ['agent', 'list', '--environment', 'build-mac', '--json'])
  assert.deepEqual(await openChat(runner, open, 'worker-chat', [], 'build-mac', list), { opened: true })
  assert.deepEqual(opened, ['folder:4034f436', 'identity:runtime:470a|repo-1::/Users/alice/projects/demo-app'])
  // a worktree this Orca does not list is tried by the server's own id
  opened.length = 0
  await openChat(runner, open, 'worker-chat', [], 'build-mac', async () => [])
  assert.deepEqual(opened, ['repo-1::/Users/alice/projects/demo-app'])
})

test('boardOnLoad returns cached board at once on tab switches and refreshes stale ones in background', async () => {
  const { boardOnLoad } = await import('./worker')
  const cached = {
    items: [item({ number: 1 })],
    failures: [],
    loadedAt: 1_000,
    groups: [],
    avatars: {},
    snoozedHere: []
  }
  const fresh = { ...cached, loadedAt: 20_000 }
  let reads = 0
  let bg = 0
  const read = async () => {
    reads++
    return fresh
  }
  const background = () => {
    bg++
  }

  // cold worker: waits for read()
  assert.equal(await boardOnLoad(null, false, 10_000, 15_000, read, background), fresh)
  assert.equal(reads, 1)
  assert.equal(bg, 0)

  // fresh cache: returns immediately without background read
  assert.equal(await boardOnLoad(cached, false, 10_000, 15_000, read, background), cached)
  assert.equal(reads, 1)
  assert.equal(bg, 0)

  // stale cache: returns cached immediately and triggers background refresh
  assert.equal(await boardOnLoad(cached, false, 20_000, 15_000, read, background), cached)
  assert.equal(reads, 1)
  assert.equal(bg, 1)

  // explicit force refresh: waits for read()
  assert.equal(await boardOnLoad(cached, true, 10_000, 15_000, read, background), fresh)
  assert.equal(reads, 2)
})
