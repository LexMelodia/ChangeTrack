import { beforeEach, describe, expect, it } from 'vitest'
import { unzipSync, strFromU8 } from 'fflate'
import { ChangeTrackDB, loadProjectData } from '../db/db'
import { ensureSeeded } from '../db/demo'
import type { ProjectData } from '../domain/types'
import { buildTemplate, type TemplateInput } from './template'
import { parseFile, type RawTable } from './parse'
import { fieldsFor, suggestMapping, type Format, type RecordType } from './model'
import { validateImport } from './validate'
import { commitImport, undoBatch } from './commit'
import { buildExport, toCsvZip, toJsonExport, toXlsxExport, toXmlExport, toCsvDataset, type DatasetKey } from './export'
import { createBackup, previewBackup, restoreProjects, restoreWorkspace } from './backup'
import { safeCell, unsafeCell } from './util'

let db: ChangeTrackDB
let data: ProjectData
const enc = (s: string | Uint8Array) => (typeof s === 'string' ? new TextEncoder().encode(s) : s)

beforeEach(async () => {
  db = new ChangeTrackDB('x' + Math.random())
  await ensureSeeded(db)
  data = (await loadProjectData('demo_crm', db))!
})

const input = (recordType: RecordType, example = true): TemplateInput => {
  const measurement = data.measurements.find((m) => m.status === 'draft')!
  return { project: data.project, version: data.versions[0], measurement, teams: data.teams, recordType, example }
}

async function importFlow(format: Format, recordType: RecordType, mutate?: (t: RawTable) => void) {
  const t = await buildTemplate(input(recordType), format)
  const parsed = await parseFile(t.name, enc(t.data))
  const table = parsed.tables.find((x) => x.name === 'Examples') ?? parsed.tables[0]
  mutate?.(table)
  const inp = input(recordType)
  const mapping = suggestMapping(table.headers, fieldsFor(recordType, inp.version))
  const validation = validateImport({ data, version: inp.version, measurement: inp.measurement, recordType, table, mapping, meta: parsed.meta, replaceOverlaps: false })
  return { parsed, table, validation, inp }
}

describe.each(['xlsx', 'csv', 'json', 'xml'] as Format[])('template round trip: %s', (format) => {
  it.each(['responses', 'aggregate'] as RecordType[])('%s re-imports cleanly and commits', async (rt) => {
    const { validation, inp } = await importFlow(format, rt)
    expect(validation.issues.filter((i) => i.severity === 'error')).toEqual([])
    expect(rt === 'responses' ? validation.responses.length : validation.aggregates.length).toBe(rt === 'responses' ? 3 : 2)
    if (rt === 'responses') expect(validation.responses.some((r) => Object.values(r.answers).includes(null))).toBe(true)
    const batch = await commitImport({ database: db, projectId: data.project.id, measurement: inp.measurement, newMeasurement: false, fileName: 'f', format, recordType: rt, validation, replaceOverlaps: false })
    expect(batch.created.length).toBeGreaterThan(0)
    const after = (await loadProjectData('demo_crm', db))!
    if (rt === 'aggregate') expect(after.aggregates).toHaveLength(2)
    else expect(after.responses.filter((r) => r.measurementId === inp.measurement.id)).toHaveLength(3)
  })
})

describe('XLSX template structure', () => {
  it('has required sheets, frozen header, data validation and an Examples sheet', async () => {
    const t = await buildTemplate(input('responses'), 'xlsx')
    const { default: ExcelJS } = await import('exceljs')
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(enc(t.data) as unknown as ArrayBuffer)
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Instructions', 'Reference Data', 'Questions', 'Responses', 'Examples'])
    const ws = wb.getWorksheet('Responses')!
    expect(ws.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 })
    expect(ws.getCell('C2').dataValidation.formulae[0]).toContain('N/A')
    expect(ws.getCell('A2').dataValidation.type).toBe('list')
  })
})

describe('validation', () => {
  it('reports row/field/reason, supports valid-only import and undo with conflict protection', async () => {
    const { validation, inp } = await importFlow('csv', 'responses', (t) => {
      t.rows[1].q_aw_1 = '9'
      t.rows[2].team = 'Nowhere'
      t.rows.push({ ...t.rows[0] }) // duplicate respondent
    })
    const errs = validation.issues.filter((i) => i.severity === 'error')
    expect(errs).toEqual(expect.arrayContaining([
      expect.objectContaining({ row: 3, field: 'q_aw_1' }), expect.objectContaining({ row: 4, field: 'team' }), expect.objectContaining({ row: 5, field: 'respondent' }),
    ]))
    expect(validation.responses).toHaveLength(1)
    expect(validation.rejectedRows).toBe(3)
    const before = await db.responses.count()
    const batch = await commitImport({ database: db, projectId: data.project.id, measurement: inp.measurement, newMeasurement: false, fileName: 'f.csv', format: 'csv', recordType: 'responses', validation, replaceOverlaps: false })
    expect(await db.responses.count()).toBe(before + 1)
    const r = await db.responses.get(batch.created[0].id)
    await db.responses.update(r!.id, { updatedAt: 'later' })
    await expect(undoBatch(batch.id, db)).rejects.toThrow(/changed after the import/)
    await db.responses.update(r!.id, { updatedAt: r!.updatedAt })
    await undoBatch(batch.id, db)
    expect(await db.responses.count()).toBe(before)
  })
  it('rejects wrong questionnaire version, record type, missing mapping and incompatible overlap', async () => {
    const { parsed, table, inp } = await importFlow('json', 'responses')
    const mk = (over: object, rt: RecordType = 'responses', map?: Record<string, string>) => validateImport({ data, version: inp.version, measurement: inp.measurement, recordType: rt, table, mapping: map ?? suggestMapping(table.headers, fieldsFor(rt, inp.version)), meta: { ...parsed.meta, ...over }, replaceOverlaps: false })
    expect(mk({ questionnaireVersionId: 'other' }).fatal).toBe(true)
    expect(mk({}, 'aggregate').issues.some((i) => i.field === 'recordType')).toBe(true)
    expect(mk({}, 'responses', { team: 'team' }).fatal).toBe(true)
  })
  it('blocks aggregate import where individual responses exist unless replacing', async () => {
    const m1 = data.measurements.find((m) => m.status === 'completed')!
    const t = await buildTemplate({ ...input('aggregate'), measurement: m1 }, 'csv')
    const parsed = await parseFile(t.name, enc(t.data))
    const args = { data, version: data.versions[0], measurement: m1, recordType: 'aggregate' as const, table: parsed.tables[0], mapping: suggestMapping(parsed.tables[0].headers, fieldsFor('aggregate', data.versions[0])), meta: {} }
    const blocked = validateImport({ ...args, replaceOverlaps: false })
    expect(blocked.aggregates).toHaveLength(0)
    expect(blocked.issues.some((i) => /already has/.test(i.reason))).toBe(true)
    const ok = validateImport({ ...args, replaceOverlaps: true })
    expect(ok.aggregates).toHaveLength(2)
    const batch = await commitImport({ database: db, projectId: data.project.id, measurement: m1, newMeasurement: false, fileName: 'x', format: 'csv', recordType: 'aggregate', validation: ok, replaceOverlaps: true })
    expect(await db.responses.where('measurementId').equals(m1.id).count()).toBe(0)
    await undoBatch(batch.id, db)
    expect(await db.responses.where('measurementId').equals(m1.id).count()).toBe(23)
  })
  it('handles missing values, auto-maps aliases and reports non-numeric counts', async () => {
    const { validation } = await importFlow('csv', 'aggregate', (t) => { t.rows[0].respondents = ''; t.rows[1].respondents = 'abc'; t.rows[0].desire = '' })
    expect(validation.aggregates[0].scores.desire).toBeNull()
    expect(validation.aggregates[0].counts.awareness).toBeNull()
    expect(validation.issues.some((i) => i.field === 'respondents' && i.row === 3)).toBe(true)
    expect(suggestMapping(['Team Name', 'Awareness score', 'n'], fieldsFor('aggregate', data.versions[0]))).toEqual({ 'Team Name': 'team', 'Awareness score': 'awareness', n: 'respondents' })
  })
})

describe('malformed and unsafe input', () => {
  it('rejects bad files with actionable messages', async () => {
    await expect(parseFile('a.json', enc('{nope'))).rejects.toThrow(/malformed/)
    await expect(parseFile('a.json', enc('{"records": {"x":1}}'))).rejects.toThrow(/records/)
    await expect(parseFile('a.json', enc('{"records": [{"a": {"b": 1}}]}'))).rejects.toThrow(/nested/)
    await expect(parseFile('a.xml', enc('<changetrack><records><record team="x"'))).rejects.toThrow()
    await expect(parseFile('a.xml', enc('<!DOCTYPE x [<!ENTITY a "b">]><changetrack/>'))).rejects.toThrow(/DOCTYPE/)
    await expect(parseFile('a.csv', enc(''))).rejects.toThrow(/empty/)
    await expect(parseFile('a.txt', enc('x'))).rejects.toThrow(/Unsupported/)
    await expect(parseFile('a.xlsx', enc('not a zip'))).rejects.toThrow(/XLSX/)
    await expect(parseFile('a.csv', new Uint8Array(11 * 1024 * 1024))).rejects.toThrow(/larger/)
  })
  it('accepts simple flat JSON records', async () => {
    const f = await parseFile('a.json', enc(JSON.stringify([{ team: 'Inside sales', respondents: 9, awareness: 3.5 }])))
    expect(f.tables[0].headers).toEqual(['team', 'respondents', 'awareness'])
  })
  it('escapes formula injection on export and reverses it on import', () => {
    expect(safeCell('=HYPERLINK("x")')).toBe(`'=HYPERLINK("x")`)
    expect(safeCell('+1')).toBe("'+1")
    expect(safeCell(5)).toBe(5)
    expect(unsafeCell("'=A1")).toBe('=A1')
  })
})

describe('export', () => {
  let all: ProjectData[]
  beforeEach(async () => { all = await Promise.all(['demo_copilot', 'demo_workflow', 'demo_crm'].map(async (id) => (await loadProjectData(id, db))!)) })
  const scope = { projectIds: ['demo_workflow'], teamId: null, measurementId: null, from: '', to: '' }
  const sets: DatasetKey[] = ['adkarResults', 'teamResults', 'historical', 'adoption', 'actions', 'configuration']

  it('omits suppressed small groups by default and reports it in metadata', () => {
    const b = buildExport(all, scope, { datasets: sets, includeSuppressed: false })
    const team = b.datasets.find((d) => d.key === 'teamResults')!
    expect(team.rows.some((r) => r[5] === 'Contracts')).toBe(false)
    expect(team.rows.filter((r) => r[5] === 'Operations')).toHaveLength(10) // unknown n is kept, 2 measurements x 5 dims
    expect(b.suppressedOmitted).toBeGreaterThan(0)
    expect(JSON.stringify(b.metadata)).toMatch(/omitted/)
    const withAll = buildExport(all, scope, { datasets: sets, includeSuppressed: true })
    expect(withAll.datasets.find((d) => d.key === 'teamResults')!.rows.some((r) => r[5] === 'Contracts')).toBe(true)
  })
  it('respects project, team, measurement and date scope; raw responses are opt in', () => {
    const b = buildExport(all, { ...scope, projectIds: ['demo_copilot'], teamId: 'demo_copilot_t_legal', measurementId: 'demo_copilot_m3' }, { datasets: ['teamResults', 'rawResponses', 'actions'], includeSuppressed: false })
    expect(new Set(b.datasets[0].rows.map((r) => r[1]))).toEqual(new Set(['demo_copilot_m3']))
    expect(new Set(b.datasets[0].rows.map((r) => r[5]))).toEqual(new Set(['Legal']))
    expect(b.datasets[1].rows.length).toBe(21 * 10)
    expect(buildExport(all, scope, { datasets: ['teamResults'], includeSuppressed: false }).datasets.find((d) => d.key === 'rawResponses')).toBeUndefined()
    const dated = buildExport(all, { ...scope, projectIds: ['demo_copilot'], from: '2999-01-01' }, { datasets: ['historical'], includeSuppressed: false })
    expect(dated.datasets[0].rows).toHaveLength(0)
    const allProjects = buildExport(all, { ...scope, projectIds: [] }, { datasets: ['historical'], includeSuppressed: false })
    expect(new Set(allProjects.datasets[0].rows.map((r) => r[0])).size).toBe(3)
  })
  it('writes all four formats with metadata', async () => {
    const b = buildExport(all, scope, { datasets: sets, includeSuppressed: false })
    const json = JSON.parse(toJsonExport(b))
    expect(json.schemaVersion).toBe(1)
    expect(json.datasets.teamResults.rows[0]).toHaveProperty('score')
    expect(json.datasets.adkarResults.rows.length).toBe(10)
    expect(toXmlExport(b)).toContain('<dataset key="teamResults"')
    expect(toXmlExport(b)).toContain('exportedAt=')
    const files = unzipSync(toCsvZip(b))
    expect(Object.keys(files).sort()).toContain('metadata.csv')
    expect(strFromU8(files['metadata.csv'])).toContain('calculationMethod')
    expect(toCsvDataset(b, 'actions')).toContain('title')
    const { default: ExcelJS } = await import('exceljs')
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load((await toXlsxExport(b)).buffer as ArrayBuffer)
    expect(wb.worksheets.map((w) => w.name)).toContain('Metadata')
    expect(wb.worksheets.length).toBe(sets.length + 1)
  })
  it('exports missing values as empty, not zero', async () => {
    const b = buildExport(all, { ...scope, projectIds: ['demo_workflow'] }, { datasets: ['adkarResults'], includeSuppressed: false })
    expect(toCsvDataset(b, 'adkarResults')).not.toMatch(/,0,/)
  })
})

describe('backup', () => {
  it('round-trips the whole workspace and validates structure', async () => {
    const backup = await createBackup('workspace', db)
    const text = JSON.stringify(backup)
    const p = await previewBackup(text, db)
    expect(p.ok).toBe(true)
    expect(p.projects.every((x) => x.exists)).toBe(true)
    const db2 = new ChangeTrackDB('y' + Math.random())
    await restoreWorkspace(p.backup!, db2)
    expect(await db2.responses.count()).toBe(await db.responses.count())
    expect(await db2.projects.count()).toBe(3)
    expect((await previewBackup('{"a":1}', db)).ok).toBe(false)
    expect((await previewBackup('nope', db)).ok).toBe(false)
    const broken = { ...backup, tables: { ...backup.tables, responses: [{ id: 'z', projectId: 'demo_crm', measurementId: 'missing' }] } }
    expect((await previewBackup(JSON.stringify(broken), db)).ok).toBe(false)
  })
  it('restores a single project by replacement or as a copy with new IDs', async () => {
    const b = await createBackup('demo_crm', db)
    expect(b.scope).toBe('project')
    expect(b.tables.projects).toHaveLength(1)
    await db.responses.where('projectId').equals('demo_crm').delete()
    await restoreProjects(b, 'replace', db)
    expect(await db.responses.where('projectId').equals('demo_crm').count()).toBe(23)
    await restoreProjects(b, 'copy', db)
    expect(await db.projects.count()).toBe(4)
    const copy = (await db.projects.toArray()).find((p) => p.id !== 'demo_crm' && p.id.startsWith('demo_crm'))!
    const copyResponses = await db.responses.where('projectId').equals(copy.id).toArray()
    expect(copyResponses).toHaveLength(23)
    expect(copyResponses.every((r) => r.measurementId.includes('_c'))).toBe(true)
    expect(await db.responses.where('projectId').equals('demo_crm').count()).toBe(23)
  })
})
