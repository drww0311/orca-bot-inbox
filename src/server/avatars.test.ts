import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, test } from 'orca/testing'
import { appAssetDirs, applyAvatarColor, botAvatars, mascotFile, mascotsByBot } from './avatars'

test("reads each bot's mascot from its folder and skips what is not a bot", async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bots-'))
  const bot = async (folder: string, json: string) => {
    await mkdir(join(dir, folder))
    await writeFile(join(dir, folder, 'bot.json'), json)
  }
  await bot('release-manager', '{"name":"Release Manager","avatar":"mascot:L2"}')
  await bot('custom', '{"name":"Custom","avatar":"file:me.png"}')
  await bot('broken', '{')
  await mkdir(join(dir, 'empty'))
  assert.deepEqual([...(await mascotsByBot(dir))], [['Release Manager', 'L2']])
})

test('picks the tile drawing, never the cut-out or rim variants', () => {
  const files = ['L2-Cj9bbzLy.webp', 'L2-cut-Xx.webp', 'L2-DQuNyW1r.svg', 'L22-Ab.svg']
  assert.equal(mascotFile(files, 'L2'), 'L2-DQuNyW1r.svg')
  assert.equal(mascotFile(files, 'K2'), undefined)
})

test('resolves mascot asset directories on Windows (including case-insensitive env and execPath) and macOS', () => {
  assert.deepEqual(
    appAssetDirs(
      'win32',
      {
        LocalAppData: 'C:\\Users\\alice\\AppData\\Local',
        programfiles: 'C:\\Program Files',
        'ProgramFiles(x86)': 'C:\\Program Files (x86)'
      },
      'C:\\Users\\alice',
      'C:\\App\\resources',
      'D:\\CustomOrca\\Orca.exe'
    ),
    [
      'C:\\App\\resources\\app.asar.unpacked\\out\\renderer\\assets',
      'D:\\CustomOrca\\resources\\app.asar.unpacked\\out\\renderer\\assets',
      'C:\\Users\\alice\\AppData\\Local\\Programs\\orca\\resources\\app.asar.unpacked\\out\\renderer\\assets',
      'C:\\Program Files\\orca\\resources\\app.asar.unpacked\\out\\renderer\\assets',
      'C:\\Program Files (x86)\\orca\\resources\\app.asar.unpacked\\out\\renderer\\assets'
    ]
  )
  assert.deepEqual(appAssetDirs('darwin', {}, '/Users/alice', undefined, undefined), [
    '/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/renderer/assets',
    '/Users/alice/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/renderer/assets'
  ])
})

test('loads SVG mascot data URLs for Japanese bot names, applies avatarColor, and skips empty asset dirs', async () => {
  const botsDir = await mkdtemp(join(tmpdir(), 'bots-ja-'))
  const emptyDir = await mkdtemp(join(tmpdir(), 'assets-empty-'))
  const assetsDir = await mkdtemp(join(tmpdir(), 'assets-ja-'))
  await mkdir(join(botsDir, 'main'))
  await writeFile(
    join(botsDir, 'main', 'bot.json'),
    JSON.stringify({ name: 'メインBot', avatar: 'mascot:J1', avatarColor: '#ffffff' }),
    'utf8'
  )
  const rawSvg = '<svg><rect style="fill:var(--avatar-bg,#b3dbf4)"/></svg>'
  await writeFile(join(assetsDir, 'J1-TestHash.svg'), rawSvg, 'utf8')
  const avatars = await botAvatars(['メインBot', '不明Bot'], botsDir, [emptyDir, assetsDir])
  assert.deepEqual(avatars, {
    メインBot: `data:image/svg+xml;base64,${Buffer.from('<svg><rect style="fill:#ffffff"/></svg>').toString('base64')}`
  })
  assert.equal(applyAvatarColor(rawSvg, null), rawSvg)
})

test("a computer without the bots folder or the app drawings, or a paired server's bot, gets no avatar and no error", async () => {
  const missing = join(tmpdir(), 'no-such-orca-bots-folder')
  assert.deepEqual(await botAvatars(['Cofounder'], missing, [join(missing, 'assets')]), {})
  const dir = await mkdtemp(join(tmpdir(), 'bots-'))
  await mkdir(join(dir, 'cofounder'))
  await writeFile(join(dir, 'cofounder', 'bot.json'), '{"name":"Cofounder","avatar":"mascot:N1"}')
  assert.deepEqual(await botAvatars(['Cofounder', 'Reviewer'], dir, [missing]), {})
})
