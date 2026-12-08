import { assert, test } from 'orca/testing'
import { createItemOpener, DEFAULT_ITEM_OPEN_MODE } from './item-opener'

test('defaults to native-home mode and routes row open to native Home detail', async () => {
  assert.equal(DEFAULT_ITEM_OPEN_MODE, 'native-home')
  const calls: string[] = []
  const opener = createItemOpener('native-home', {
    openNativeHome: async (target) => void calls.push(`native:${target.bot}:${target.number}`),
    toggleInlineDetail: async (target) => void calls.push(`inline:${target.bot}:${target.number}`)
  })
  await opener.openItem({ number: 42, bot: 'MainBot', botId: 'bot-1' })
  await opener.openAnswer({ number: 42, bot: 'MainBot', botId: 'bot-1' })
  assert.deepEqual(calls, ['native:MainBot:42', 'native:MainBot:42'])
})

test('inline mode toggles inline detail on row open while routing answer actions to native Home detail', async () => {
  const calls: string[] = []
  const opener = createItemOpener('inline', {
    openNativeHome: async (target) => void calls.push(`native:${target.bot}:${target.number}`),
    toggleInlineDetail: async (target) => void calls.push(`inline:${target.bot}:${target.number}`)
  })
  await opener.openItem({ number: 42, bot: 'MainBot', botId: 'bot-1' })
  await opener.openAnswer({ number: 42, bot: 'MainBot', botId: 'bot-1' })
  assert.deepEqual(calls, ['inline:MainBot:42', 'native:MainBot:42'])
})
