import { execFile } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { posix, win32 } from 'node:path'

/** Preferred Windows executable extensions: native `.exe` before batch wrappers so spawns stay shell-free. */
const WIN_EXTENSIONS = ['.exe', '.cmd', '.bat', '.com']

type Env = Record<string, string | undefined>

export type ResolveOptions = {
  platform?: NodeJS.Platform
  env?: Env
  exists?: (candidate: string) => boolean
  resourcesPath?: string
}

const pathApi = (platform: NodeJS.Platform) => (platform === 'win32' ? win32 : posix)

const isFile = (candidate: string): boolean => {
  try {
    return existsSync(candidate) && statSync(candidate).isFile()
  } catch {
    return false
  }
}

/** Finds the PATH variable name in `env`, matching case-insensitively on Windows (`Path` vs `PATH`). */
function pathKeyOf(env: Env, platform: NodeJS.Platform): string {
  if (platform !== 'win32') return 'PATH'
  return Object.keys(env).find((key) => key.toLowerCase() === 'path') ?? 'PATH'
}

const stripQuotes = (entry: string): string => entry.trim().replace(/^"+|"+$/g, '')

/** Extra folders where the Orca CLI lives when a GUI app does not inherit a login shell's PATH. */
export function extraPaths(
  platform: NodeJS.Platform = process.platform,
  env: Env = process.env,
  resourcesPath: string | undefined = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath
): string[] {
  const api = pathApi(platform)
  const dirs: string[] = []
  if (resourcesPath) dirs.push(api.join(resourcesPath, 'bin'))
  if (platform === 'win32') {
    const localAppData = env.LOCALAPPDATA ?? (env.USERPROFILE ? api.join(env.USERPROFILE, 'AppData', 'Local') : '')
    if (localAppData) dirs.push(api.join(localAppData, 'Programs', 'orca', 'resources', 'bin'))
    if (env.ProgramFiles) dirs.push(api.join(env.ProgramFiles, 'orca', 'resources', 'bin'))
    if (env['ProgramFiles(x86)']) dirs.push(api.join(env['ProgramFiles(x86)'], 'orca', 'resources', 'bin'))
    if (env.USERPROFILE) dirs.push(api.join(env.USERPROFILE, '.local', 'bin'))
  } else {
    dirs.push('/Applications/Orca.app/Contents/Resources/bin', '/opt/homebrew/bin', '/usr/local/bin')
    if (env.HOME) dirs.push(api.join(env.HOME, '.local', 'bin'))
  }
  return dirs.filter(Boolean)
}

/** Deduplicated search PATH combining the process PATH with Orca's own install folders. */
export function buildPath(
  platform: NodeJS.Platform = process.platform,
  env: Env = process.env,
  resourcesPath: string | undefined = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath
): string {
  const sep = pathApi(platform).delimiter
  const raw = env[pathKeyOf(env, platform)] ?? ''
  const seen = new Set<string>()
  const entries: string[] = []
  for (const part of [...raw.split(sep), ...extraPaths(platform, env, resourcesPath)]) {
    const cleaned = stripQuotes(part)
    if (!cleaned) continue
    const key = platform === 'win32' ? cleaned.toLowerCase() : cleaned
    if (seen.has(key)) continue
    seen.add(key)
    entries.push(cleaned)
  }
  return entries.join(sep)
}

function windowsExtensions(env: Env): string[] {
  const pathext = (env.PATHEXT ?? '')
    .split(';')
    .map((ext) => ext.trim().toLowerCase())
    .filter((ext) => ext.startsWith('.'))
  return [...new Set([...WIN_EXTENSIONS, ...pathext])]
}

/** Resolves a command name against the combined PATH, handling Windows executable extensions. */
export function resolveCommand(command: string, options: ResolveOptions = {}): string {
  const platform = options.platform ?? process.platform
  const env = options.env ?? process.env
  const exists = options.exists ?? isFile
  const api = pathApi(platform)
  const search = buildPath(platform, env, options.resourcesPath).split(api.delimiter).filter(Boolean)

  if (command.includes('/') || (platform === 'win32' && command.includes('\\'))) {
    if (exists(command)) return command
    if (platform === 'win32' && !api.extname(command)) {
      for (const ext of windowsExtensions(env)) {
        const candidate = `${command}${ext}`
        if (exists(candidate)) return candidate
      }
    }
    return command
  }

  if (platform === 'win32') {
    const exts = api.extname(command) ? [''] : windowsExtensions(env)
    for (const dir of search) {
      for (const ext of exts) {
        const candidate = api.join(dir, `${command}${ext}`)
        if (exists(candidate)) return candidate
      }
    }
    return command
  }

  const found = search.map((dir) => api.join(dir, command)).find((candidate) => exists(candidate))
  return found ?? command
}

/** Updates PATH in a copy of `env` under its existing key name, avoiding `Path` + `PATH` duplicates on Windows. */
export function mergePathEnv(env: Env, nextPath: string, platform: NodeJS.Platform = process.platform): Env {
  return { ...env, [pathKeyOf(env, platform)]: nextPath }
}

/** Batch wrappers (`.cmd`/`.bat`) on Windows require a shell since Node 20.12+; `.exe` stays shell-free. */
export function needsShell(resolved: string, platform: NodeJS.Platform = process.platform): boolean {
  return platform === 'win32' && /\.(?:cmd|bat)$/i.test(resolved)
}

export class CommandError extends Error {}

/** Runs a CLI and rejects with its first stderr line, so the panel can say why. */
export function run(command: string, args: string[], input?: string, timeoutMs = 20_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const resolved = resolveCommand(command)
    const nextPath = buildPath()
    const child = execFile(
      resolved,
      args,
      {
        timeout: timeoutMs,
        maxBuffer: 16 * 1024 * 1024,
        encoding: 'utf8',
        windowsHide: true,
        shell: needsShell(resolved),
        env: mergePathEnv(process.env, nextPath)
      },
      (error, stdout, stderr) => {
        if (!error) return resolve(stdout)
        const code = (error as NodeJS.ErrnoException).code
        const cause =
          code === 'ENOENT'
            ? `${command} is not installed or not on the PATH`
            : error.killed
              ? `${command} timed out after ${timeoutMs} ms`
              : (stderr
                  .trim()
                  .split(/\r?\n/)
                  .find((line) => line.trim()) ?? error.message)
        reject(new CommandError(cause))
      }
    )
    if (input !== undefined) child.stdin?.end(input, 'utf8')
  })
}
