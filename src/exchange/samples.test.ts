import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { ChangeTrackDB, loadProjectData } from '../db/db'
import { DEMO_PROJECT_ID, ensureSeeded } from '../db/demo'
import type { Measurement, ProjectData } from '../domain/types'
import { fieldsFor, suggestMapping, type RecordType } from './model'
import { parseFile } from './parse'
import { validateImport } from './validate'

let data: ProjectData

beforeAll(async () => {
  const db = new ChangeTrackDB('samples-' + Math.random())
  await ensureSeeded(db)
  data = (await loadProjectData(DEMO_PROJECT_ID, db))!
})

/** Runs a file from public/samples through the same steps as the import wizard, importing into "A new assessment". */
async function check(file: string, recordType: RecordType) {
  const parsed = await parseFile(file, new Uint8Array(readFileSync(`public/samples/${file}`)))
  const table = parsed.tables.find((t) => t.name === 'Responses' || t.name === 'Team Results') ?? parsed.tables[0]
  const version = data.versions[data.versions.length - 1]
  const measurement: Measurement = { id: 'msr_new', projectId: data.project.id, name: 'Imported assessment', date: '2026-12-01', status: 'draft', questionnaireVersionId: version.id, teamIds: data.teams.map((t) => t.id), createdAt: '', updatedAt: '' }
  const mapping = suggestMapping(table.headers, fieldsFor(recordType, version))
  return validateImport({ data, version, measurement, recordType, table, mapping, meta: parsed.meta, replaceOverlaps: false })
}

describe('demo sample files', () => {
  it.each([
    ['copilot-responses.xlsx', 'responses', 24],
    ['copilot-responses.csv', 'responses', 24],
    ['copilot-team-scores.xml', 'aggregate', 4],
  ] as const)('%s passes validation without errors', async (file, type, accepted) => {
    const v = await check(file, type)
    expect(v.issues.filter((i) => i.severity === 'error')).toEqual([])
    expect(v.fatal).toBe(false)
    expect(v.rejectedRows).toBe(0)
    expect(v.responses.length + v.aggregates.length).toBe(accepted)
  })

  it('the error variant rejects exactly the four broken rows and keeps the valid ones', async () => {
    const v = await check('copilot-responses-with-errors.csv', 'responses')
    expect(v.totalRows).toBe(10)
    expect(v.rejectedRows).toBe(4)
    expect(v.responses).toHaveLength(6)
    const reasons = v.issues.filter((i) => i.severity === 'error').map((i) => i.reason).join('\n')
    expect(reasons).toMatch(/Invalid score "7"/)
    expect(reasons).toMatch(/Unknown team "Compliance"/)
    expect(reasons).toMatch(/Respondent alias is required/)
    expect(reasons).toMatch(/Invalid score "=SUM/)
  })
})
