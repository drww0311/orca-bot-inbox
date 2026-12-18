// Each bot's mascot, as Orca's own bot list draws it. A bot's folder holds `bot.json` with
// `"avatar": "mascot:N1"`, and the Orca app ships the drawings; both are read from disk, so the panel
// gets them as data URLs and never touches the network.
import { readdir, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, win32 } from 'node:path'
import { readEnv } from './exec'

const BOTS_DIR = join(homedir(), '.orca', 'bots')
const MASCOT = /^mascot:([A-Z]\d)$/

export type AssetDirsOptions = {
  platform?: NodeJS.Platform
  env?: NodeJS.ProcessEnv
  execPath?: string
}

/** The folders Orca's mascot drawings ship in. On Windows the worker runs from the install it is part of, so that
 *  install is tried first, then the per-user and system-wide defaults; elsewhere the two macOS app bundles remain. */
export function appAssetDirs(options: AssetDirsOptions = {}): string[] {
  const platform = options.platform ?? process.platform
  const env = options.env ?? process.env
  const execPath = options.execPath ?? process.execPath
  if (platform === 'win32') {
    const assets = ['resources', 'app.asar.unpacked', 'out', 'renderer', 'assets']
    const localAppData = readEnv(env, 'LOCALAPPDATA', platform)
    const programFiles = readEnv(env, 'ProgramFiles', platform)
    return [
      execPath ? win32.join(win32.dirname(execPath), ...assets) : '',
      localAppData ? win32.join(localAppData, 'Programs', 'orca', ...assets) : '',
      programFiles ? win32.join(programFiles, 'orca', ...assets) : ''
    ].filter(Boolean)
  }
  return ['/Applications/Orca.app', join(homedir(), 'Applications', 'Orca.app')].map((app) =>
    join(app, 'Contents/Resources/app.asar.unpacked/out/renderer/assets')
  )
}

const APP_ASSETS = appAssetDirs()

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

const UPLOAD = /^upload:/
const IMAGE_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif'
}

/** The picture each bot whose `bot.json` says `"avatar": "upload:<id>"` keeps beside it as `avatar.<ext>`,
 *  as a data URL keyed by bot name. Orca stores an uploaded avatar in the bot's own folder. */
export async function uploadsByBot(botsDir = BOTS_DIR): Promise<Map<string, string>> {
  const found = new Map<string, string>()
  const folders = await readdir(botsDir).catch(() => [] as string[])
  await Promise.all(
    folders.map(async (folder) => {
      try {
        const bot = JSON.parse(await readFile(join(botsDir, folder, 'bot.json'), 'utf8')) as {
          name?: unknown
          avatar?: unknown
        }
        if (typeof bot.name !== 'string' || typeof bot.avatar !== 'string' || !UPLOAD.test(bot.avatar)) return
        const files = await readdir(join(botsDir, folder))
        const file = files.find((f) => /^avatar\.[a-z]+$/i.test(f) && IMAGE_TYPES[f.split('.')[1].toLowerCase()])
        if (!file) return
        const data = await readFile(join(botsDir, folder, file))
        found.set(bot.name, `data:${IMAGE_TYPES[file.split('.')[1].toLowerCase()]};base64,${data.toString('base64')}`)
      } catch {
        // a folder without a readable bot.json or picture gets no upload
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
const assetDirFiles = new Map<string, string[]>()

/**
 * Each named bot's mascot as a data URL. A bot whose folder is not on this computer (one of a
 * paired server) or an app whose drawings are elsewhere gets none: the panel draws its initial,
 * never an error.
 */
export async function botAvatars(
  names: readonly string[],
  botsDir = BOTS_DIR,
  appAssets: readonly string[] = APP_ASSETS
): Promise<Record<string, string>> {
  const uploads = await uploadsByBot(botsDir).catch(() => new Map<string, string>())
  const uploaded: Record<string, string> = {}
  for (const name of names) {
    const src = uploads.get(name)
    if (src) uploaded[name] = src
  }
  const mascots = await mascotsByBot(botsDir).catch(() => new Map<string, string>())
  if (!mascots.size) return uploaded
  for (const dir of appAssets) {
    let files = assetDirFiles.get(dir) ?? null
    if (!files) {
      files = await readdir(dir).catch(() => null)
      if (files) assetDirFiles.set(dir, files)
    }
    if (!files) continue
    const avatars: Record<string, string> = { ...uploaded }
    for (const name of names) {
      if (avatars[name]) continue
      const mascot = mascots.get(name)
      const file = mascot && mascotFile(files, mascot)
      if (!file) continue
      if (!cache.has(file)) {
        const svg = await readFile(join(dir, file)).catch(() => null)
        if (!svg) continue
        cache.set(file, `data:image/svg+xml;base64,${svg.toString('base64')}`)
      }
      avatars[name] = cache.get(file)!
    }
    return avatars
  }
  return uploaded
}
