// The bot groups of this computer, as Orca's Bots sidebar lists them. No CLI command or host method
// lists them, so they are read from Orca's own orchestration database, opened read-only for one
// query and closed at once: the plugin never writes there. No database, or a build with no groups
// table, reads as no groups; a read that fails is thrown, so the worker keeps the groups it had.
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, posix, win32 } from 'node:path'

/** A group as its stored record holds it: members by bot id, each in the room through one session. */
type RawGroup = {
  id?: unknown
  name?: unknown
  hostId?: unknown
  folderWorkspaceId?: unknown
  members?: { botId?: unknown; sessionId?: unknown }[]
  formerSessionIds?: unknown
  threads?: { members?: { sessionId?: unknown }[]; formerSessionIds?: unknown }[]
}

/** A group as the worker uses it: its members by bot id, and every chat session its rooms hold. */
export type StoredGroup = {
  id: string
  name: string
  memberIds: string[]
  /** The group's home folder workspace, where its room opens. */
  workspaceId: string | null
  /** The sessions its members speak through, in the room and its threads, current or former. */
  sessionIds: string[]
}

/** Where Orca keeps its data: the folder Electron names after the app, `Orca`, on every platform. */
export function orcaUserData(
  platform: NodeJS.Platform = process.platform,
  env: Record<string, string | undefined> = process.env,
  home = homedir()
): string {
  const set = env.ORCA_USER_DATA_PATH?.trim()
  if (set) return set
  const { join } = platform === 'win32' ? win32 : posix
  if (platform === 'darwin') return join(home, 'Library/Application Support/Orca')
  if (platform === 'win32') return join(env.APPDATA ?? join(home, 'AppData/Roaming'), 'Orca')
  return join(env.XDG_CONFIG_HOME ?? join(home, '.config'), 'Orca')
}

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : []

const sessionsOf = (members: { sessionId?: unknown }[] | undefined) => strings((members ?? []).map((m) => m.sessionId))

/** One stored record as a group, or null for one this computer does not host or cannot read. */
export function toStoredGroup(record: string): StoredGroup | null {
  let raw: RawGroup
  try {
    raw = JSON.parse(record) as RawGroup
  } catch {
    return null
  }
  if (typeof raw.id !== 'string' || typeof raw.name !== 'string' || !Array.isArray(raw.members)) return null
  // a group hosted by a paired computer lists bots this one does not have
  if (raw.hostId != null && raw.hostId !== 'local') return null
  const threads = Array.isArray(raw.threads) ? raw.threads : []
  return {
    id: raw.id,
    name: raw.name,
    memberIds: strings(raw.members.map((member) => member.botId)),
    workspaceId: typeof raw.folderWorkspaceId === 'string' ? raw.folderWorkspaceId : null,
    sessionIds: [
      ...sessionsOf(raw.members),
      ...strings(raw.formerSessionIds),
      ...threads.flatMap((thread) => [...sessionsOf(thread.members), ...strings(thread.formerSessionIds)])
    ]
  }
}

/** Groups in the order Orca's sidebar shows them: the order the person set, then the oldest first. */
const GROUPS_QUERY = `SELECT g.record AS record FROM bot_groups g
  LEFT JOIN bot_group_sidebar s ON s.group_id = g.id
  ORDER BY s.sidebar_order IS NULL, s.sidebar_order, g.rowid`
/** The same on a build that keeps no sidebar order: the oldest first. */
const GROUPS_UNORDERED = 'SELECT record FROM bot_groups ORDER BY rowid'

const hasTable = (db: import('node:sqlite').DatabaseSync, name: string) =>
  db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !== undefined

/** Reads the stored records; `readRecords` stands in for the database in tests. A failed read throws. */
export async function storedGroups(
  readRecords: () => Promise<string[]> = () => readGroupRecords(join(orcaUserData(), 'orchestration.db'))
): Promise<StoredGroup[]> {
  const seen = new Set<string>()
  return (await readRecords()).flatMap((record) => {
    const group = toStoredGroup(record)
    if (!group || seen.has(group.id)) return []
    seen.add(group.id)
    return [group]
  })
}

async function readGroupRecords(file: string): Promise<string[]> {
  if (!existsSync(file)) return []
  // loaded on use: a Node without node:sqlite still reads every bot, only without groups
  const { DatabaseSync } = await import('node:sqlite')
  // Orca writes while the plugin reads: wait a moment for its lock rather than fail the read
  const db = new DatabaseSync(file, { readOnly: true, timeout: 1000 })
  try {
    if (!hasTable(db, 'bot_groups')) return []
    return db
      .prepare(hasTable(db, 'bot_group_sidebar') ? GROUPS_QUERY : GROUPS_UNORDERED)
      .all()
      .flatMap((row) => (typeof row.record === 'string' ? [row.record] : []))
  } finally {
    db.close()
  }
}
