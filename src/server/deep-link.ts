// Opens an Orca deep link (`orca://bot/<botId>?botItem=<number>`) from the plugin worker.
// The worker runs inside Electron with ELECTRON_RUN_AS_NODE=1, so that variable must be stripped
// before handing the URL to the OS; otherwise Windows spawns Orca.exe in Node mode instead of
// forwarding the link to the running Orca window.
import { execFile } from 'node:child_process'
import { win32 } from 'node:path'

const BOT_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/
const MAX_ITEM_NUMBER = 9_999_999_999

/** Formats an Orca deep link to a bot item's native Home detail pane, or null when invalid. */
export function botItemDeepLink(botId: string, itemNumber: number): string | null {
  const id = botId.trim()
  if (!BOT_ID_PATTERN.test(id)) return null
  if (!Number.isInteger(itemNumber) || itemNumber < 1 || itemNumber > MAX_ITEM_NUMBER) return null
  return `orca://bot/${id}?botItem=${itemNumber}`
}

/** Returns a copy of `env` without ELECTRON_RUN_AS_NODE (case-insensitive on Windows). */
export function stripElectronRunAsNode(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform
): NodeJS.ProcessEnv {
  const next: NodeJS.ProcessEnv = {}
  for (const [key, value] of Object.entries(env)) {
    if (platform === 'win32' ? key.toLowerCase() === 'electron_run_as_node' : key === 'ELECTRON_RUN_AS_NODE') continue
    next[key] = value
  }
  return next
}

function readWinEnv(env: NodeJS.ProcessEnv, name: string): string {
  const target = name.toLowerCase()
  const key = Object.keys(env).find((entry) => entry.toLowerCase() === target)
  return (key ? env[key] : undefined)?.trim() ?? ''
}

export type DeepLinkCommand = { command: string; args: string[] }

/**
 * OS command that hands an `orca://` URL to the registered Orca desktop app without invoking a
 * shell (so `?` and `&` never need shell escaping and no console window flashes on Windows).
 */
export function deepLinkCommand(
  url: string,
  options: { platform?: NodeJS.Platform; env?: NodeJS.ProcessEnv } = {}
): DeepLinkCommand {
  const platform = options.platform ?? process.platform
  const env = options.env ?? process.env
  if (platform === 'win32') {
    const systemRoot = readWinEnv(env, 'SystemRoot') || readWinEnv(env, 'windir')
    const command = systemRoot ? win32.join(systemRoot, 'System32', 'rundll32.exe') : 'rundll32.exe'
    return { command, args: ['url.dll,FileProtocolHandler', url] }
  }
  if (platform === 'darwin') return { command: '/usr/bin/open', args: [url] }
  return { command: 'xdg-open', args: [url] }
}

export type DeepLinkLauncher = (
  command: string,
  args: string[],
  env: NodeJS.ProcessEnv
) => Promise<{ ok: boolean; reason?: string }>

const defaultLauncher: DeepLinkLauncher = (command, args, env) =>
  new Promise((resolve) => {
    execFile(command, args, { env, windowsHide: true, timeout: 10_000 }, (error, _stdout, stderr) => {
      if (!error) return resolve({ ok: true })
      const line = stderr
        .split(/\r?\n/)
        .map((entry) => entry.trim())
        .find(Boolean)
      resolve({ ok: false, reason: line ?? error.message })
    })
  })

/** Opens a validated `orca://` deep link in the running Orca desktop window. */
export async function openDeepLink(
  url: string,
  options: { platform?: NodeJS.Platform; env?: NodeJS.ProcessEnv; launch?: DeepLinkLauncher } = {}
): Promise<{ opened: boolean; reason?: string }> {
  const platform = options.platform ?? process.platform
  const env = stripElectronRunAsNode(options.env ?? process.env, platform)
  const { command, args } = deepLinkCommand(url, { platform, env })
  const launch = options.launch ?? defaultLauncher
  const result = await launch(command, args, env)
  return result.ok ? { opened: true } : { opened: false, reason: result.reason }
}
