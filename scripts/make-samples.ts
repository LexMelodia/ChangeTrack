/**
 * Regenerates the demo sample files in public/samples (npm run samples).
 * Uses the app's own template builders and the seeded demo project, so the files always match what the import wizard expects.
 * All data is fictional.
 */
import 'fake-indexeddb/auto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { ChangeTrackDB, loadProjectData } from '../src/db/db'
import { DEMO_PROJECT_ID, seedDemo } from '../src/db/demo'
import { DIMENSIONS, type Measurement } from '../src/domain/types'
import { buildTemplate, type Row, type TemplateInput } from '../src/exchange/template'

const OUT = new URL('../public/samples/', import.meta.url)

// Small deterministic generator, so regenerated files are identical.
let seed = 4242
const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
const answer = (mean: number) => Math.max(1, Math.min(5, Math.round(mean + (rand() - 0.5) * 2.2)))

const database = new ChangeTrackDB('samples-script')
await seedDemo(database)
const data = await loadProjectData(DEMO_PROJECT_ID, database)
if (!data) throw new Error('Demo project was not seeded.')
const version = data.versions[data.versions.length - 1]
const teams = data.teams.filter((t) => !t.archived)

// A not-yet-existing assessment, so the wizard offers "A new assessment…" and nothing overlaps with demo data.
const measurement: Measurement = {
  id: 'sample_follow_up_3', projectId: data.project.id, name: 'Follow-up 3', date: '2026-12-01', status: 'draft',
  questionnaireVersionId: version.id, teamIds: teams.map((t) => t.id), createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
}
const input = (recordType: TemplateInput['recordType'], rows: Row[]): TemplateInput => ({ project: data.project, version, measurement, teams, recordType, example: false, rows })

// Illustrative team means per dimension (Tax, Legal, Research..., Administration order follows the demo teams).
const MEANS: Record<string, number[]> = {}
teams.forEach((t, i) => { MEANS[t.name] = [4.2, 3.9, 3.1 + i * 0.25, 3.0 + i * 0.3, 3.5].map((v) => Math.min(4.8, v + (t.name === 'Legal' ? -0.4 : 0))) })

const responseRows = (perTeam: number): Row[] => teams.flatMap((t) => Array.from({ length: perTeam }, (_, j) => {
  const r: Row = { team: t.name, respondent: `F3-${t.name.slice(0, 3).toUpperCase()}-${String(j + 1).padStart(2, '0')}`, comment: '' }
  version.questions.forEach((q) => { r[q.id] = answer(MEANS[t.name][DIMENSIONS.indexOf(q.dimension)]) })
  if (j === 2) r[version.questions[3 + (j % 4)].id] = 'N/A'
  return r
}))

const teamScoreRows: Row[] = teams.map((t) => {
  const r: Row = { team: t.name, respondents: Math.min(t.eligible ?? 10, Math.max(6, Math.round((t.eligible ?? 12) * 0.8))), note: '' }
  DIMENSIONS.forEach((d, i) => { r[d] = Math.round(MEANS[t.name][i] * 10) / 10 })
  return r
})

// Six valid rows plus four deliberate problems, each on its own row: scale value, unknown team, missing alias, formula.
const valid = responseRows(2).slice(0, 6)
const q = version.questions.map((x) => x.id)
const base = valid[0]
const errorRows: Row[] = [
  ...valid,
  { ...base, respondent: 'ERR-01', [q[0]]: 7 },
  { ...base, respondent: 'ERR-02', team: 'Compliance' },
  { ...base, respondent: '' },
  { ...base, respondent: 'ERR-04', [q[4]]: '=SUM(C2:C5)' },
]

mkdirSync(OUT, { recursive: true })
const write = async (name: string, rows: Row[], type: TemplateInput['recordType'], format: 'xlsx' | 'csv' | 'xml') => {
  const t = await buildTemplate(input(type, rows), format)
  writeFileSync(new URL(name, OUT), t.data)
  console.log(`wrote public/samples/${name} (${rows.length} rows)`)
}
await write('copilot-responses.xlsx', responseRows(6), 'responses', 'xlsx')
await write('copilot-responses.csv', responseRows(6), 'responses', 'csv')
await write('copilot-team-scores.xml', teamScoreRows, 'aggregate', 'xml')
await write('copilot-responses-with-errors.csv', errorRows, 'responses', 'csv')
