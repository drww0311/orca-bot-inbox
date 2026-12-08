import { assert, test } from 'orca/testing'
import { botItemDeepLink, deepLinkCommand, openDeepLink, stripElectronRunAsNode } from './deep-link'

test('builds validated Orca bot item deep links and rejects unsafe inputs', () => {
  assert.equal(
    botItemDeepLink('c22adcfd-11e6-43a4-84ee-8433b2fd69ef', 93),
    'orca://bot/c22adcfd-11e6-43a4-84ee-8433b2fd69ef?botItem=93'
  )
  assert.equal(botItemDeepLink('', 93), null)
  assert.equal(botItemDeepLink('bot/with/slash', 93), null)
  assert.equal(botItemDeepLink('bot?x=1', 93), null)
  assert.equal(botItemDeepLink('bot_1', 0), null)
  assert.equal(botItemDeepLink('bot_1', -5), null)
  assert.equal(botItemDeepLink('bot_1', 1.5), null)
})

test('strips ELECTRON_RUN_AS_NODE case-insensitively on Windows and exact-case elsewhere', () => {
  assert.deepEqual(
    stripElectronRunAsNode({ Electron_Run_As_Node: '1', SystemRoot: 'C:\\Windows', KEEP: 'yes' }, 'win32'),
    { SystemRoot: 'C:\\Windows', KEEP: 'yes' }
  )
  assert.deepEqual(stripElectronRunAsNode({ ELECTRON_RUN_AS_NODE: '1', PATH: '/usr/bin' }, 'darwin'), {
    PATH: '/usr/bin'
  })
})

test('picks the shell-free OS deep-link command per platform', () => {
  const url = 'orca://bot/bot-1?botItem=42'
  assert.deepEqual(deepLinkCommand(url, { platform: 'win32', env: { SystemRoot: 'C:\\Windows' } }), {
    command: 'C:\\Windows\\System32\\rundll32.exe',
    args: ['url.dll,FileProtocolHandler', url]
  })
  assert.deepEqual(deepLinkCommand(url, { platform: 'win32', env: { systemroot: 'D:\\Win' } }), {
    command: 'D:\\Win\\System32\\rundll32.exe',
    args: ['url.dll,FileProtocolHandler', url]
  })
  assert.deepEqual(deepLinkCommand(url, { platform: 'darwin', env: {} }), {
    command: '/usr/bin/open',
    args: [url]
  })
  assert.deepEqual(deepLinkCommand(url, { platform: 'linux', env: {} }), {
    command: 'xdg-open',
    args: [url]
  })
})

test('openDeepLink launches with ELECTRON_RUN_AS_NODE removed and reports launcher errors', async () => {
  const seen: { command: string; args: string[]; env: NodeJS.ProcessEnv }[] = []
  const ok = await openDeepLink('orca://bot/bot-1?botItem=7', {
    platform: 'win32',
    env: { ELECTRON_RUN_AS_NODE: '1', SystemRoot: 'C:\\Windows', USERPROFILE: 'C:\\Users\\alice' },
    launch: async (command, args, env) => {
      seen.push({ command, args, env })
      return { ok: true }
    }
  })
  assert.deepEqual(ok, { opened: true })
  assert.equal(seen.length, 1)
  assert.equal(seen[0]!.command, 'C:\\Windows\\System32\\rundll32.exe')
  assert.deepEqual(seen[0]!.args, ['url.dll,FileProtocolHandler', 'orca://bot/bot-1?botItem=7'])
  assert.equal('ELECTRON_RUN_AS_NODE' in seen[0]!.env, false)
  assert.equal(seen[0]!.env.USERPROFILE, 'C:\\Users\\alice')

  const failed = await openDeepLink('orca://bot/bot-1?botItem=7', {
    platform: 'darwin',
    env: {},
    launch: async () => ({ ok: false, reason: 'no handler' })
  })
  assert.deepEqual(failed, { opened: false, reason: 'no handler' })
})
