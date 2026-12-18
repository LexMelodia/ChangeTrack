import { z } from 'zod'
import { ALL_TABLES, PROJECT_TABLES, db, type ChangeTrackDB } from '../db/db'

export const BACKUP_SCHEMA = 'changetrack.backup'
export const BACKUP_VERSION = 1

type Row = Record<string, unknown> & { id: string }
export interface Backup { schema: string; schemaVersion: number; exportedAt: string; scope: 'workspace' | 'project'; tables: Record<string, Row[]> }

const rowSchema = z.object({ id: z.string().min(1) }).passthrough()
const backupSchema = z.object({
  schema: z.literal(BACKUP_SCHEMA),
  schemaVersion: z.number(),
  exportedAt: z.string(),
  scope: z.enum(['workspace', 'project']),
  tables: z.record(z.string(), z.array(rowSchema)),
})

export async function createBackup(scope: 'workspace' | string, database: ChangeTrackDB = db): Promise<Backup> {
  const tables: Record<string, Row[]> = {}
  for (const name of ALL_TABLES) {
    const all = (await database.table(name).toArray()) as Row[]
    tables[name] = scope === 'workspace' ? all
      : name === 'projects' ? all.filter((r) => r.id === scope)
      : (PROJECT_TABLES as readonly string[]).includes(name) ? all.filter((r) => r.projectId === scope) : []
  }
  return { schema: BACKUP_SCHEMA, schemaVersion: BACKUP_VERSION, exportedAt: new Date().toISOString(), scope: scope === 'workspace' ? 'workspace' : 'project', tables }
}

export interface BackupPreview { ok: boolean; errors: string[]; backup?: Backup; counts: Record<string, number>; projects: { id: string; name: string; exists: boolean }[] }

export async function previewBackup(text: string, database: ChangeTrackDB = db): Promise<BackupPreview> {
  const fail = (e: string): BackupPreview => ({ ok: false, errors: [e], counts: {}, projects: [] })
  if (text.length > 64 * 1024 * 1024) return fail('The backup file is too large.')
  let json: unknown
  try { json = JSON.parse(text) } catch { return fail('The file is not valid JSON.') }
  const parsed = backupSchema.safeParse(json)
  if (!parsed.success) return fail('This is not a ChangeTrack backup file (missing or invalid structure).')
  const b = parsed.data as Backup
  if (b.schemaVersion > BACKUP_VERSION) return fail(`This backup uses a newer schema (v${b.schemaVersion}) than this app supports (v${BACKUP_VERSION}).`)
  const errors: string[] = []
  const unknown = Object.keys(b.tables).filter((t) => !(ALL_TABLES as readonly string[]).includes(t))
  if (unknown.length) errors.push(`Unknown tables: ${unknown.join(', ')}.`)
  const projects = b.tables.projects ?? []
  const ids = new Set(projects.map((p) => p.id))
  for (const t of PROJECT_TABLES) for (const r of b.tables[t] ?? []) if (!ids.has(String(r.projectId))) { errors.push(`Table "${t}" has a record that refers to a missing project.`); break }
  const meas = new Set((b.tables.measurements ?? []).map((m) => m.id))
  for (const t of ['responses', 'aggregates'] as const) for (const r of b.tables[t] ?? []) if (!meas.has(String(r.measurementId))) { errors.push(`Table "${t}" has a record that refers to a missing measurement.`); break }
  const existing = new Set((await database.projects.toArray()).map((p) => p.id))
  return {
    ok: errors.length === 0, errors, backup: b,
    counts: Object.fromEntries(Object.entries(b.tables).map(([k, v]) => [k, v.length])),
    projects: projects.map((p) => ({ id: p.id, name: String(p.name), exists: existing.has(p.id) })),
  }
}

/** Replace the entire workspace with the backup contents. */
export async function restoreWorkspace(b: Backup, database: ChangeTrackDB = db): Promise<void> {
  await database.transaction('rw', database.tables, async () => {
    for (const name of ALL_TABLES) await database.table(name).clear()
    for (const name of ALL_TABLES) if (b.tables[name]?.length) await database.table(name).bulkPut(b.tables[name])
    await database.meta.put({ key: 'demoSeeded', value: true })
  })
}

const remap = (v: unknown, map: Map<string, string>): unknown => {
  if (typeof v === 'string') return map.get(v) ?? v
  if (Array.isArray(v)) return v.map((x) => remap(x, map))
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [map.get(k) ?? k, remap(x, map)]))
  return v
}

/** Merge a backup into the workspace. `replace` overwrites projects with the same ID; `copy` imports them under fresh IDs. */
export async function restoreProjects(b: Backup, mode: 'replace' | 'copy', database: ChangeTrackDB = db): Promise<void> {
  let tables = b.tables
  if (mode === 'copy') {
    const existing = new Set((await database.projects.toArray()).map((p) => p.id))
    const conflicting = (b.tables.projects ?? []).filter((p) => existing.has(p.id))
    const map = new Map<string, string>()
    for (const p of conflicting) {
      for (const t of PROJECT_TABLES) for (const r of b.tables[t] ?? []) if (r.projectId === p.id) map.set(r.id, `${r.id}_c${Date.now().toString(36)}`)
      map.set(p.id, `${p.id}_c${Date.now().toString(36)}`)
    }
    tables = Object.fromEntries(Object.entries(b.tables).map(([k, rows]) => [k, rows.map((r) => remap(r, map) as Row)]))
    for (const p of tables.projects ?? []) if (map.size && conflicting.some((c) => map.get(c.id) === p.id)) { p.name = `${String(p.name)} (restored copy)`; p.isDemo = false }
  }
  await database.transaction('rw', database.tables, async () => {
    if (mode === 'replace') for (const p of tables.projects ?? []) {
      for (const t of PROJECT_TABLES) await database.table(t).where('projectId').equals(p.id).delete()
    }
    for (const name of ALL_TABLES) if (tables[name]?.length) await database.table(name).bulkPut(tables[name])
  })
}
