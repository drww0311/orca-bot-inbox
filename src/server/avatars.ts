// Each bot's mascot, as Orca's own bot list draws it. A bot's folder holds `bot.json` with
// `"avatar": "mascot:N1"`, and the Orca app ships the drawings; both are read from disk, so the panel
// gets them as data URLs and never touches the network.
import { readdir, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, posix, win32 } from 'node:path'

const BOTS_DIR = join(homedir(), '.orca', 'bots')
const MASCOT = /^mascot:([A-Z]\d)$/

/** Candidate directories where Orca ships its mascot SVG assets on macOS and Windows. */
export function appAssetDirs(
  platform: NodeJS.Platform = process.platform,
  env: Record<string, string | undefined> = process.env,
  home: string = homedir(),
  resourcesPath: string | undefined = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath
): string[] {
  const api = platform === 'win32' ? win32 : posix
  const sub = api.join('app.asar.unpacked', 'out', 'renderer', 'assets')
  const dirs: string[] = []
  if (resourcesPath) dirs.push(api.join(resourcesPath, sub))
  if (platform === 'win32') {
    const localAppData = env.LOCALAPPDATA ?? (home ? api.join(home, 'AppData', 'Local') : '')
    if (localAppData) dirs.push(api.join(localAppData, 'Programs', 'orca', 'resources', sub))
    if (env.ProgramFiles) dirs.push(api.join(env.ProgramFiles, 'orca', 'resources', sub))
    if (env['ProgramFiles(x86)']) dirs.push(api.join(env['ProgramFiles(x86)'], 'orca', 'resources', sub))
  } else {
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

/** The mascot id each bot named in its folder wears, keyed by bot name. */
export async function mascotsByBot(botsDir = BOTS_DIR): Promise<Map<string, string>> {
  const found = new Map<string, string>()
  const folders = await readdir(botsDir).catch(() => [] as string[])
  await Promise.all(
    folders.map(async (folder) => {
      try {
        const bot = JSON.parse(await readFile(join(botsDir, folder, 'bot.json'), 'utf8')) as {
          name?: unknown
          avatar?: unknown
        }
        const mascot = typeof bot.avatar === 'string' ? MASCOT.exec(bot.avatar)?.[1] : undefined
        if (typeof bot.name === 'string' && mascot) found.set(bot.name, mascot)
      } catch {
        // a folder without a readable bot.json is not a bot
      }
    })
  )
  return found
}

/** `N1-<hash>.svg` in Orca's renderer assets: the tile with its background, as the bot list shows it. */
export function mascotFile(files: readonly string[], mascot: string): string | undefined {
  return files.find((file) => new RegExp(`^${mascot}-[A-Za-z0-9_-]+\\.svg$`).test(file))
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
  const mascots = await mascotsByBot(botsDir).catch(() => new Map<string, string>())
  if (!mascots.size) return {}
  for (const dir of assetDirs) {
    const files = await readdir(dir).catch(() => null)
    if (!files) continue
    const avatars: Record<string, string> = {}
    for (const name of names) {
      const mascot = mascots.get(name)
      const file = mascot && mascotFile(files, mascot)
      if (!file) continue
      const full = join(dir, file)
      if (!cache.has(full)) {
        const svg = await readFile(full).catch(() => null)
        if (!svg) continue
        cache.set(full, `data:image/svg+xml;base64,${svg.toString('base64')}`)
      }
      avatars[name] = cache.get(full)!
    }
    return avatars
  }
  return {}
}
