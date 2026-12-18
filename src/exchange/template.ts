import { XMLBuilder } from 'fast-xml-parser'
import Papa from 'papaparse'
import { DIMENSIONS, type Measurement, type Project, type QuestionnaireVersion, type Team } from '../domain/types'
import { SCHEMA_ID, SCHEMA_VERSION, SHEET_NAME, fieldsFor, instructionLines, type Format, type RecordType } from './model'
import { safeCell } from './util'

export interface TemplateInput {
  project: Project
  version: QuestionnaireVersion
  measurement: Measurement
  teams: Team[]
  recordType: RecordType
  example: boolean
  /** Pre-filled data rows (used to build the demo sample files); leave out for ordinary templates. */
  rows?: Row[]
}

export type Row = Record<string, string | number | null>

export function templateRows(i: TemplateInput): { headers: string[]; rows: Row[] } {
  const fields = fieldsFor(i.recordType, i.version)
  const headers = fields.map((f) => f.id)
  if (i.rows) return { headers, rows: i.rows }
  const rows: Row[] = []
  if (i.example) {
    if (i.recordType === 'responses') {
      const team = i.teams[0]?.name ?? 'Team'
      for (let n = 1; n <= 3; n++) {
        const r: Row = { team, respondent: `EXAMPLE-${String(n).padStart(2, '0')}`, comment: n === 1 ? 'Example comment (optional)' : '' }
        i.version.questions.forEach((q, qi) => { r[q.id] = n === 3 && qi === 4 ? 'N/A' : ((qi + n) % 3) + 3 })
        rows.push(r)
      }
    } else {
      i.teams.slice(0, 3).forEach((t, ti) => {
        const r: Row = { team: t.name, respondents: 8 + ti, note: ti === 0 ? 'Example note (optional)' : '' }
        DIMENSIONS.forEach((d, di) => { r[d] = 3 + ((di + ti) % 3) * 0.5 })
        rows.push(r)
      })
    }
  }
  return { headers, rows }
}

const metaOf = (i: TemplateInput) => ({
  schema: SCHEMA_ID, schemaVersion: SCHEMA_VERSION, recordType: i.recordType,
  projectId: i.project.id, projectName: i.project.name, questionnaireVersionId: i.version.id, questionnaireVersion: i.version.version,
  measurementId: i.measurement.id, measurementName: i.measurement.name, measurementDate: i.measurement.date,
})

export function toCsv(i: TemplateInput): string {
  const { headers, rows } = templateRows(i)
  return Papa.unparse({ fields: headers, data: rows.map((r) => headers.map((h) => safeCell(r[h] ?? ''))) }, { newline: '\r\n' })
}

export const instructionsText = (i: TemplateInput) => [
  ...instructionLines(i.recordType), '',
  `Project: ${i.project.name}`, `Assessment: ${i.measurement.name} (${i.measurement.date})`, `Questionnaire version: ${i.version.version}`, '',
  'Columns:', ...fieldsFor(i.recordType, i.version).map((f) => `  ${f.id} â€” ${f.label}${f.required ? ' (required)' : ''}`), '',
  `Teams: ${i.teams.map((t) => t.name).join(', ')}`,
  'Scale: 1 = ' + i.version.anchors[0] + ' â€¦ 5 = ' + i.version.anchors[4] + '; N/A or blank = not answered.',
].join('\n')

export function toJson(i: TemplateInput): string {
  const { rows } = templateRows(i)
  const records = rows.map((r) => i.recordType === 'responses'
    ? { team: r.team, respondent: r.respondent, answers: Object.fromEntries(i.version.questions.map((q) => [q.id, typeof r[q.id] === 'number' ? r[q.id] : null])), comment: r.comment ?? '' }
    : { team: r.team, respondents: r.respondents ?? null, scores: Object.fromEntries(DIMENSIONS.map((d) => [d, r[d] ?? null])), note: r.note ?? '' })
  return JSON.stringify({
    ...metaOf(i), instructions: instructionLines(i.recordType),
    questionnaire: { versionId: i.version.id, version: i.version.version, scale: { min: 1, max: 5, anchors: i.version.anchors }, questions: i.version.questions },
    teams: i.teams.map((t) => ({ id: t.id, name: t.name })), records,
  }, null, 2)
}

export function toXml(i: TemplateInput): string {
  const { rows } = templateRows(i)
  const records = rows.map((r) => i.recordType === 'responses'
    ? { '@_team': r.team, '@_respondent': r.respondent, answer: i.version.questions.filter((q) => typeof r[q.id] === 'number').map((q) => ({ '@_question': q.id, '#text': r[q.id] })), comment: r.comment ?? '' }
    : { '@_team': r.team, '@_respondents': r.respondents ?? '', score: DIMENSIONS.filter((d) => r[d] != null).map((d) => ({ '@_dimension': d, '#text': r[d] })), note: r.note ?? '' })
  const doc = {
    '?xml': { '@_version': '1.0', '@_encoding': 'UTF-8' },
    changetrack: {
      '@_schema': SCHEMA_ID, '@_schemaVersion': SCHEMA_VERSION, '@_recordType': i.recordType,
      project: { '@_id': i.project.id, '@_name': i.project.name },
      questionnaire: { '@_versionId': i.version.id, '@_version': i.version.version, question: i.version.questions.map((q) => ({ '@_id': q.id, '@_dimension': q.dimension, '#text': q.text })) },
      measurement: { '@_id': i.measurement.id, '@_name': i.measurement.name, '@_date': i.measurement.date },
      teams: { team: i.teams.map((t) => ({ '@_id': t.id, '@_name': t.name })) },
      instructions: { line: instructionLines(i.recordType) },
      records: { record: records },
    },
  }
  return new XMLBuilder({ ignoreAttributes: false, format: true, suppressEmptyNode: true, suppressBooleanAttributes: false }).build(doc)
}

export async function toXlsx(i: TemplateInput): Promise<Uint8Array> {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  wb.creator = 'ChangeTrack'
  const fields = fieldsFor(i.recordType, i.version)
  const { headers, rows } = templateRows({ ...i, example: true })
  const sheetName = SHEET_NAME[i.recordType]

  const ins = wb.addWorksheet('Instructions')
  ins.columns = [{ width: 34 }, { width: 90 }]
  instructionLines(i.recordType).forEach((l) => ins.addRow([l]))
  ins.addRow([])
  ins.addRow(['Template metadata (do not edit)']).font = { bold: true }
  const meta = metaOf(i)
  for (const [k, v] of Object.entries({ schema: meta.schema, schema_version: meta.schemaVersion, record_type: meta.recordType, project_id: meta.projectId, project_name: meta.projectName, questionnaire_version_id: meta.questionnaireVersionId, questionnaire_version: meta.questionnaireVersion, measurement_id: meta.measurementId, measurement_name: meta.measurementName, measurement_date: meta.measurementDate })) ins.addRow([k, safeCell(v)])
  ins.getRow(1).font = { bold: true }

  const ref = wb.addWorksheet('Reference Data')
  ref.columns = [{ header: 'Teams', width: 30 }, { header: 'Team ID', width: 30 }]
  ref.getRow(1).font = { bold: true }
  i.teams.forEach((t) => ref.addRow([safeCell(t.name), t.id]))

  const qs = wb.addWorksheet('Questions')
  qs.columns = [{ header: 'Question ID', width: 16 }, { header: 'Dimension', width: 16 }, { header: 'Statement', width: 70 }]
  qs.getRow(1).font = { bold: true }
  i.version.questions.forEach((q) => qs.addRow([q.id, q.dimension, safeCell(q.text)]))
  qs.addRow([]); qs.addRow(['Scale', '', i.version.anchors.map((a, n) => `${n + 1} = ${a}`).join('; ') + '; N/A = not answered'])

  const build = (name: string, data: Row[]) => {
    const ws = wb.addWorksheet(name)
    ws.columns = headers.map((h) => ({ header: h, key: h, width: h === 'team' ? 22 : h === 'respondent' ? 18 : h === 'comment' || h === 'note' ? 36 : 14 }))
    ws.views = [{ state: 'frozen', ySplit: 1 }]
    ws.getRow(1).font = { bold: true }
    data.forEach((r) => ws.addRow(headers.map((h) => (typeof r[h] === 'string' ? safeCell(r[h] as string) : r[h] ?? null))))
    if (name !== 'Examples') {
      const teamCol = headers.indexOf('team') + 1
      for (let n = 2; n <= 301; n++) {
        ws.getCell(n, teamCol).dataValidation = { type: 'list', allowBlank: true, formulae: [`'Reference Data'!$A$2:$A$${Math.max(2, i.teams.length + 1)}`], showErrorMessage: true, errorTitle: 'Unknown team', error: 'Choose a team from the list.' }
        fields.forEach((f, ci) => {
          if (i.recordType === 'responses' && f.id.startsWith('q_')) ws.getCell(n, ci + 1).dataValidation = { type: 'list', allowBlank: true, formulae: ['"1,2,3,4,5,N/A"'], showErrorMessage: true, errorTitle: 'Invalid score', error: 'Use 1â€“5 or N/A.' }
          if (i.recordType === 'aggregate' && (DIMENSIONS as readonly string[]).includes(f.id)) ws.getCell(n, ci + 1).dataValidation = { type: 'decimal', operator: 'between', allowBlank: true, formulae: [1, 5], showErrorMessage: true, errorTitle: 'Invalid score', error: 'Enter a number from 1 to 5.' }
        })
      }
    }
    return ws
  }
  build(sheetName, i.rows ?? [])
  if (i.example) build('Examples', rows)
  const buf = await wb.xlsx.writeBuffer()
  return new Uint8Array(buf as ArrayBuffer)
}

export async function buildTemplate(i: TemplateInput, format: Format): Promise<{ name: string; mime: string; data: string | Uint8Array }> {
  const base = `changetrack-${i.recordType === 'responses' ? 'responses' : 'team-results'}-template${i.example ? '-example' : ''}`
  switch (format) {
    case 'csv': return { name: `${base}.csv`, mime: 'text/csv', data: '\uFEFF' + toCsv(i) }
    case 'json': return { name: `${base}.json`, mime: 'application/json', data: toJson(i) }
    case 'xml': return { name: `${base}.xml`, mime: 'application/xml', data: toXml(i) }
    case 'xlsx': return { name: `${base}.xlsx`, mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', data: await toXlsx(i) }
  }
}

