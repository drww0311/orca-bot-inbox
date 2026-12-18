import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, test } from 'orca/testing'
import { appAssetDirs, botAvatars, mascotFile, mascotsByBot } from './avatars'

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

test("a computer without the bots folder or the app drawings, or a paired server's bot, gets no avatar and no error", async () => {
  const { botAvatars } = await import('./avatars')
  const missing = join(tmpdir(), 'no-such-orca-bots-folder')
  assert.deepEqual(await botAvatars(['Cofounder'], missing, [join(missing, 'assets')]), {})
  const dir = await mkdtemp(join(tmpdir(), 'bots-'))
  await mkdir(join(dir, 'cofounder'))
  await writeFile(join(dir, 'cofounder', 'bot.json'), '{"name":"Cofounder","avatar":"mascot:N1"}')
  assert.deepEqual(await botAvatars(['Cofounder', 'Reviewer'], dir, [missing]), {})
})

test('resolves the install beside the Windows worker first, then the per-user and system-wide defaults', () => {
  assert.deepEqual(
    appAssetDirs({
      platform: 'win32',
      env: { LOCALAPPDATA: 'C:\\Users\\dev\\AppData\\Local', ProgramFiles: 'C:\\Program Files' },
      execPath: 'D:\\tools\\Orca.exe'
    }),
    [
      'D:\\tools\\resources\\app.asar.unpacked\\out\\renderer\\assets',
      'C:\\Users\\dev\\AppData\\Local\\Programs\\orca\\resources\\app.asar.unpacked\\out\\renderer\\assets',
      'C:\\Program Files\\orca\\resources\\app.asar.unpacked\\out\\renderer\\assets'
    ]
  )
  assert.deepEqual(appAssetDirs({ platform: 'win32', env: { localappdata: 'D:\\OrcaData' }, execPath: '' }), [
    'D:\\OrcaData\\Programs\\orca\\resources\\app.asar.unpacked\\out\\renderer\\assets'
  ])
})

test('keeps macOS on its two app bundles whatever the worker runs from', () => {
  const bundles = ['/Applications/Orca.app', join(homedir(), 'Applications', 'Orca.app')]
  assert.deepEqual(
    appAssetDirs({ platform: 'darwin', env: {}, execPath: '/Applications/Orca.app/Contents/MacOS/Orca' }),
    bundles.map((app) => join(app, 'Contents/Resources/app.asar.unpacked/out/renderer/assets'))
  )
})

test('uses the first install that has the drawings, so a worker without them falls back', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bots-'))
  await mkdir(join(dir, 'cofounder'))
  await writeFile(join(dir, 'cofounder', 'bot.json'), '{"name":"Cofounder","avatar":"mascot:N1"}')
  const without = join(
    await mkdtemp(join(tmpdir(), 'install-')),
    'resources',
    'app.asar.unpacked',
    'out',
    'renderer',
    'assets'
  )
  const withDrawing = await mkdtemp(join(tmpdir(), 'install-'))
  await writeFile(join(withDrawing, 'N1-CLSw0sqZ.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>')
  const avatars = await botAvatars(['Cofounder'], dir, [without, withDrawing])
  assert.deepEqual(Object.keys(avatars), ['Cofounder'])
  assert.ok(avatars.Cofounder.startsWith('data:image/svg+xml;base64,'))
})

test('a bot with an uploaded picture wears it, even when the app drawings are missing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bots-'))
  await mkdir(join(dir, 'moko'))
  await writeFile(join(dir, 'moko', 'bot.json'), '{"name":"Moko - CTO","avatar":"upload:337d4177a44d4c6a"}')
  await writeFile(join(dir, 'moko', 'avatar.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  await mkdir(join(dir, 'nopic'))
  await writeFile(join(dir, 'nopic', 'bot.json'), '{"name":"No Pic","avatar":"upload:abc"}')
  const missing = join(tmpdir(), 'no-such-orca-assets')
  const avatars = await botAvatars(['Moko - CTO', 'No Pic'], dir, [missing])
  assert.deepEqual(Object.keys(avatars), ['Moko - CTO'])
  assert.ok(avatars['Moko - CTO'].startsWith('data:image/png;base64,'))
})

test('a Windows computer whose installs hold no drawings gets no avatar and no error', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bots-'))
  await mkdir(join(dir, 'cofounder'))
  await writeFile(join(dir, 'cofounder', 'bot.json'), '{"name":"Cofounder","avatar":"mascot:N1"}')
  const dirs = appAssetDirs({ platform: 'win32', env: {}, execPath: 'C:\\Nowhere\\Orca.exe' })
  assert.deepEqual(await botAvatars(['Cofounder'], dir, dirs), {})
})
