import { assert, test } from 'orca/testing'
import { CommandError, buildPath, firstStderrLine, run, which, withPath } from './exec'

const files = (paths: string[], caseInsensitive = false) => {
  const known = new Set(paths.map((filePath) => (caseInsensitive ? filePath.toLowerCase() : filePath)))
  return (candidate: string) => known.has(caseInsensitive ? candidate.toLowerCase() : candidate)
}

test('resolves orca.exe on Windows from Path and ignores orca.cmd and extensionless shims', () => {
  const shim = 'C:\\Users\\dev\\.local\\bin\\orca'
  const cli = 'C:\\Users\\dev\\AppData\\Local\\Programs\\orca\\resources\\bin\\orca.exe'
  const cmd = 'C:\\Users\\dev\\AppData\\Local\\Programs\\orca\\resources\\bin\\orca.cmd'
  const found = which('orca', {
    platform: 'win32',
    env: {
      Path: 'C:\\Users\\dev\\.local\\bin;C:\\Windows\\System32;"C:\\Users\\dev\\AppData\\Local\\Programs\\orca\\resources\\bin"'
    },
    execPath: 'C:\\Users\\dev\\AppData\\Local\\Programs\\orca\\Orca.exe',
    homeDir: 'C:\\Users\\dev',
    isFile: files([shim, cmd, cli], true)
  })
  assert.equal(found, cli)
})

test('finds resources\\bin\\orca.exe beside Orca.exe on Windows when PATH omits Orca', () => {
  const app = 'C:\\Users\\dev\\AppData\\Local\\Programs\\orca\\Orca.exe'
  const cli = 'C:\\Users\\dev\\AppData\\Local\\Programs\\orca\\resources\\bin\\orca.exe'
  const found = which('orca', {
    platform: 'win32',
    env: { Path: 'C:\\Windows\\System32', ELECTRON_RUN_AS_NODE: '1' },
    execPath: app,
    homeDir: 'C:\\Users\\dev',
    isFile: files([app, cli], true)
  })
  assert.equal(found, cli)
})

test('never resolves ELECTRON_RUN_AS_NODE host Orca.exe even when its folder is on PATH', () => {
  const app = 'C:\\Users\\dev\\AppData\\Local\\Programs\\orca\\Orca.exe'
  const cli = 'C:\\Users\\dev\\AppData\\Local\\Programs\\orca\\resources\\bin\\orca.exe'
  const found = which('orca', {
    platform: 'win32',
    env: {
      PATH: 'C:\\Users\\dev\\AppData\\Local\\Programs\\orca;C:\\Windows\\System32',
      ELECTRON_RUN_AS_NODE: '1'
    },
    execPath: app,
    homeDir: 'C:\\Users\\dev',
    isFile: files([app, cli], true)
  })
  assert.equal(found, cli)

  const missing = which('orca', {
    platform: 'win32',
    env: {
      PATH: 'C:\\Users\\dev\\AppData\\Local\\Programs\\orca',
      ELECTRON_RUN_AS_NODE: '1'
    },
    execPath: app,
    homeDir: 'C:\\Users\\dev',
    isFile: files([app], true)
  })
  assert.equal(missing, null)
})

test('preserves macOS and Linux lookup and passes explicit paths through', () => {
  assert.equal(
    which('orca', {
      platform: 'darwin',
      env: { PATH: '/usr/bin:/bin' },
      execPath: '/Applications/Orca.app/Contents/MacOS/Orca',
      homeDir: '/Users/dev',
      isFile: files(['/Applications/Orca.app/Contents/Resources/bin/orca'])
    }),
    '/Applications/Orca.app/Contents/Resources/bin/orca'
  )
  assert.equal(
    which('orca', {
      platform: 'linux',
      env: { PATH: '/usr/bin' },
      execPath: '/opt/orca/orca',
      homeDir: '/home/dev',
      isFile: files(['/opt/orca/resources/bin/orca'])
    }),
    '/opt/orca/resources/bin/orca'
  )
  assert.equal(which('/custom/bin/orca', { platform: 'darwin', isFile: files([]) }), '/custom/bin/orca')
  assert.equal(which('C:\\custom\\orca.exe', { platform: 'win32', isFile: files([]) }), 'C:\\custom\\orca.exe')
})

test('withPath avoids duplicate Path/PATH entries on Windows and buildPath uses the platform delimiter', () => {
  const pathValue = buildPath({
    platform: 'win32',
    env: { Path: 'C:\\Windows\\System32', LOCALAPPDATA: 'C:\\Users\\dev\\AppData\\Local' },
    execPath: 'C:\\Users\\dev\\AppData\\Local\\Programs\\orca\\Orca.exe',
    homeDir: 'C:\\Users\\dev'
  })
  assert.ok(pathValue.includes(';C:\\Users\\dev\\AppData\\Local\\Programs\\orca\\resources\\bin'))
  const childEnv = withPath({ Path: 'C:\\Windows\\System32', FOO: 'bar' }, pathValue, 'win32')
  assert.deepEqual(
    Object.keys(childEnv).filter((key) => key.toLowerCase() === 'path'),
    ['Path']
  )
  assert.equal(childEnv.Path, pathValue)
  assert.equal(childEnv.FOO, 'bar')

  const posixEnv = withPath({ PATH: '/usr/bin' }, '/usr/bin:/usr/local/bin', 'darwin')
  assert.equal(posixEnv.PATH, '/usr/bin:/usr/local/bin')
})

test('firstStderrLine trims CRLF and falls back when stderr is blank', () => {
  assert.equal(firstStderrLine('\r\n  first line\r\nsecond line\r\n', 'fallback'), 'first line')
  assert.equal(firstStderrLine('  \r\n\t\n', 'fallback'), 'fallback')
})

test('run executes commands, reports first stderr line without CR, and rejects missing commands cleanly', async () => {
  const output = await run(process.execPath, ['-e', 'process.stdout.write("hello")'])
  assert.equal(output, 'hello')

  await assert.rejects(
    run(process.execPath, ['-e', 'process.stderr.write("boom\\r\\ndetails\\r\\n"); process.exit(1)']),
    (error: unknown) => error instanceof CommandError && error.message === 'boom'
  )

  await assert.rejects(
    run('definitely-not-an-installed-orca-command-xyz', []),
    (error: unknown) => error instanceof CommandError && error.message.includes('is not installed or not on the PATH')
  )
})
