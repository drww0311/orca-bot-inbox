// Each bot's mascot, as Orca's own bot list draws it. A bot's folder holds `bot.json` with
// `"avatar": "mascot:N1"` (and optional `"avatarColor": "#ffffff"`), and the Orca app ships the
// drawings; both are read from disk, so the panel gets them as data URLs and never touches the
// network.
import { readdir, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, posix, win32 } from 'node:path'

const BOTS_DIR = join(homedir(), '.orca', 'bots')
const MASCOT = /^mascot:([A-Z]\d)$/
const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/

function readEnv(env: Record<string, string | undefined>, name: string, platform: NodeJS.Platform): string {
  if (platform !== 'win32') return env[name] ?? ''
  const target = name.toLowerCase()
  const key = Object.keys(env).find((entry) => entry.toLowerCase() === target)
  return (key ? env[key] : undefined) ?? ''
}

/** Candidate directories where Orca ships its mascot SVG assets on macOS and Windows. */
export function appAssetDirs(
  platform: NodeJS.Platform = process.platform,
  env: Record<string, string | undefined> = process.env,
  home: string = homedir(),
  resourcesPath: string | undefined = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath,
  execPath: string | undefined = platform === process.platform ? process.execPath : undefined
): string[] {
  const api = platform === 'win32' ? win32 : posix
  const sub = api.join('app.asar.unpacked', 'out', 'renderer', 'assets')
  const dirs: string[] = []
  if (resourcesPath) dirs.push(api.join(resourcesPath, sub))
  if (platform === 'win32') {
    if (execPath) dirs.push(api.join(api.dirname(execPath), 'resources', sub))
    const localAppData = readEnv(env, 'LOCALAPPDATA', platform) || (home ? api.join(home, 'AppData', 'Local') : '')
    if (localAppData) dirs.push(api.join(localAppData, 'Programs', 'orca', 'resources', sub))
    const programFiles = readEnv(env, 'ProgramFiles', platform)
    if (programFiles) dirs.push(api.join(programFiles, 'orca', 'resources', sub))
    const programFilesX86 = readEnv(env, 'ProgramFiles(x86)', platform)
    if (programFilesX86) dirs.push(api.join(programFilesX86, 'orca', 'resources', sub))
  } else {
    if (platform === 'darwin' && execPath) dirs.push(api.resolve(api.dirname(execPath), '..', 'Resources', sub))
    dirs.push(
      api.join('/Applications/Orca.app/Contents/Resources', sub),
      ...(home ? [api.join(home, 'Applications', 'Orca.app', 'Contents', 'Resources', sub)] : [])
    )
  }
  const seen = new Set<string>()
  return dirs.filter((dir) => {
    const key = platform === 'win32' ? dir.toLowerCase() : dir
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export type BotMascotInfo = { mascot: string; color: string | null }

/** Each bot's mascot id and optional custom tile background color, keyed by bot name. */
export async function mascotInfoByBot(botsDir = BOTS_DIR): Promise<Map<string, BotMascotInfo>> {
  const found = new Map<string, BotMascotInfo>()
  const folders = await readdir(botsDir).catch(() => [] as string[])
  await Promise.all(
    folders.map(async (folder) => {
      try {
        const bot = JSON.parse(await readFile(join(botsDir, folder, 'bot.json'), 'utf8')) as {
          name?: unknown
          avatar?: unknown
          avatarColor?: unknown
        }
        const mascot = typeof bot.avatar === 'string' ? MASCOT.exec(bot.avatar)?.[1] : undefined
        const color =
          typeof bot.avatarColor === 'string' && HEX_COLOR.test(bot.avatarColor.trim()) ? bot.avatarColor.trim() : null
        if (typeof bot.name === 'string' && mascot) found.set(bot.name, { mascot, color })
      } catch {
        // a folder without a readable bot.json is not a bot
      }
    })
  )
  return found
}

/** The mascot id each bot named in its folder wears, keyed by bot name. */
export async function mascotsByBot(botsDir = BOTS_DIR): Promise<Map<string, string>> {
  const info = await mascotInfoByBot(botsDir)
  return new Map([...info.entries()].map(([name, entry]) => [name, entry.mascot]))
}

/** `N1-<hash>.svg` in Orca's renderer assets: the tile with its background, as the bot list shows it. */
export function mascotFile(files: readonly string[], mascot: string): string | undefined {
  return files.find((file) => new RegExp(`^${mascot}-[A-Za-z0-9_-]+\\.svg$`).test(file))
}

/** Applies a bot's custom `avatarColor` to Orca's mascot SVG tile background, matching Orca's sidebar. */
export function applyAvatarColor(svg: string, color: string | null): string {
  if (!color || !HEX_COLOR.test(color)) return svg
  return svg.replace(/var\(--avatar-bg,\s*#[0-9a-fA-F]{3,8}\)/g, color)
}

const cache = new Map<string, string>()

/**
 * Each named bot's mascot as a data URL. A bot whose folder is not on this computer (one of a
 * paired server) or an app whose drawings are elsewhere gets none: the panel draws its initial,
 * never an error.
 */
export async function botAvatars(
  names: readonly string[],
  botsDir = BOTS_DIR,
  assetDirs: readonly string[] = appAssetDirs()
): Promise<Record<string, string>> {
  const mascots = await mascotInfoByBot(botsDir).catch(() => new Map<string, BotMascotInfo>())
  if (!mascots.size) return {}
  for (const dir of assetDirs) {
    const files = await readdir(dir).catch(() => null)
    if (!files || !files.length) continue
    const avatars: Record<string, string> = {}
    for (const name of names) {
      const info = mascots.get(name)
      const file = info && mascotFile(files, info.mascot)
      if (!file || !info) continue
      const full = join(dir, file)
      const cacheKey = `${full}::${info.color ?? ''}`
      if (!cache.has(cacheKey)) {
        const raw = await readFile(full, 'utf8').catch(() => null)
        if (!raw) continue
        const colored = applyAvatarColor(raw, info.color)
        cache.set(cacheKey, `data:image/svg+xml;base64,${Buffer.from(colored, 'utf8').toString('base64')}`)
      }
      avatars[name] = cache.get(cacheKey)!
    }
    if (Object.keys(avatars).length) return avatars
  }
  return {}
}
