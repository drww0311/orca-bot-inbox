import { assert, test } from 'orca/testing'
import { buildPath, CommandError, extraPaths, mergePathEnv, needsShell, resolveCommand, run } from './exec'

test('Windows extraPaths includes Orca standard install folders and falls back to USERPROFILE', () => {
  const dirs = extraPaths(
    'win32',
    {
      LOCALAPPDATA: 'C:\\Users\\alice\\AppData\\Local',
      ProgramFiles: 'C:\\Program Files',
      'ProgramFiles(x86)': 'C:\\Program Files (x86)',
      USERPROFILE: 'C:\\Users\\alice'
    },
    'C:\\App\\resources'
  )
  assert.deepEqual(dirs, [
    'C:\\App\\resources\\bin',
    'C:\\Users\\alice\\AppData\\Local\\Programs\\orca\\resources\\bin',
    'C:\\Program Files\\orca\\resources\\bin',
    'C:\\Program Files (x86)\\orca\\resources\\bin',
    'C:\\Users\\alice\\.local\\bin'
  ])

  const fallback = extraPaths('win32', { USERPROFILE: 'C:\\Users\\bob' }, undefined)
  assert.deepEqual(fallback, [
    'C:\\Users\\bob\\AppData\\Local\\Programs\\orca\\resources\\bin',
    'C:\\Users\\bob\\.local\\bin'
  ])
})

test('resolveCommand prefers orca.exe over orca.cmd on Windows so spawns stay shell-free', () => {
  const env = {
    Path: 'C:\\Windows\\System32;"C:\\Custom\\Orca\\bin"',
    LOCALAPPDATA: 'C:\\Users\\alice\\AppData\\Local',
    PATHEXT: '.COM;.EXE;.BAT;.CMD'
  }
  const files = new Set([
    'C:\\Users\\alice\\AppData\\Local\\Programs\\orca\\resources\\bin\\orca.cmd',
    'C:\\Users\\alice\\AppData\\Local\\Programs\\orca\\resources\\bin\\orca.exe'
  ])
  const resolved = resolveCommand('orca', {
    platform: 'win32',
    env,
    exists: (candidate) => files.has(candidate),
    resourcesPath: undefined
  })
  assert.equal(resolved, 'C:\\Users\\alice\\AppData\\Local\\Programs\\orca\\resources\\bin\\orca.exe')
  assert.equal(needsShell(resolved, 'win32'), false)
})

test('resolveCommand falls back to .cmd on Windows, strips quotes from Path, and marks shell needed', () => {
  const env = { Path: '"C:\\Tools\\Orca Bin";C:\\Windows\\System32' }
  const files = new Set(['C:\\Tools\\Orca Bin\\orca.cmd'])
  const resolved = resolveCommand('orca', {
    platform: 'win32',
    env,
    exists: (candidate) => files.has(candidate),
    resourcesPath: undefined
  })
  assert.equal(resolved, 'C:\\Tools\\Orca Bin\\orca.cmd')
  assert.equal(needsShell(resolved, 'win32'), true)
})

test('resolveCommand handles explicit extension, explicit path, and POSIX lookup', () => {
  const winFiles = new Set(['C:\\Custom\\orca.exe', 'C:\\Bin\\orca.exe'])
  assert.equal(
    resolveCommand('orca.exe', {
      platform: 'win32',
      env: { PATH: 'C:\\Bin' },
      exists: (candidate) => winFiles.has(candidate),
      resourcesPath: undefined
    }),
    'C:\\Bin\\orca.exe'
  )
  assert.equal(
    resolveCommand('C:\\Custom\\orca', {
      platform: 'win32',
      env: {},
      exists: (candidate) => winFiles.has(candidate),
      resourcesPath: undefined
    }),
    'C:\\Custom\\orca.exe'
  )
  assert.equal(
    resolveCommand('orca', {
      platform: 'darwin',
      env: { PATH: '/usr/bin', HOME: '/Users/alice' },
      exists: (candidate) => candidate === '/Applications/Orca.app/Contents/Resources/bin/orca',
      resourcesPath: undefined
    }),
    '/Applications/Orca.app/Contents/Resources/bin/orca'
  )
  assert.equal(needsShell('/Applications/Orca.app/Contents/Resources/bin/orca', 'darwin'), false)
})

test('buildPath deduplicates case-insensitively on Windows and mergePathEnv preserves Path key', () => {
  const env = {
    Path: 'C:\\Users\\alice\\AppData\\Local\\Programs\\orca\\resources\\bin;"C:\\Windows\\System32"',
    LOCALAPPDATA: 'C:\\Users\\Alice\\AppData\\Local'
  }
  const built = buildPath('win32', env, undefined)
  assert.equal(built, 'C:\\Users\\alice\\AppData\\Local\\Programs\\orca\\resources\\bin;C:\\Windows\\System32')
  const merged = mergePathEnv(env, built, 'win32')
  assert.equal(merged.Path, built)
  assert.equal('PATH' in merged, false)
})

test('run preserves UTF-8 Japanese stdout, handles CRLF stderr, and rejects ENOENT with CommandError', async () => {
  const out = await run(process.execPath, ['-e', 'process.stdout.write(JSON.stringify({ bot: "メインBot" }))'])
  assert.deepEqual(JSON.parse(out), { bot: 'メインBot' })

  await assert.rejects(
    run(process.execPath, ['-e', 'process.stderr.write("\\r\\n日本語エラー\\r\\nsecond line\\r\\n"); process.exit(1)']),
    (error: unknown) => error instanceof CommandError && error.message === '日本語エラー'
  )

  await assert.rejects(
    run('definitely-not-an-installed-command-xyz', []),
    (error: unknown) => error instanceof CommandError && /not installed or not on the PATH/.test(error.message)
  )
})
