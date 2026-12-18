import { DIMENSIONS, type AggregateTeamResult, type Dimension, type IndividualResponse, type Measurement, type ProjectData, type QuestionnaireVersion, type Team } from '../domain/types'
import { NA_TOKENS, SCHEMA_ID, SCHEMA_VERSION, fieldsFor, type FileMeta, type RecordType } from './model'
import type { RawTable } from './parse'

export interface Issue { row: number; field: string; reason: string; severity: 'error' | 'warning' }
export interface AcceptedResponse { row: number; team: Team; respondent: string; answers: Record<string, number | null>; comment: string }
export interface AcceptedAggregate { row: number; team: Team; scores: Record<Dimension, number | null>; counts: Record<Dimension, number | null>; note: string }
export interface ValidationResult {
  issues: Issue[]
  responses: AcceptedResponse[]
  aggregates: AcceptedAggregate[]
  totalRows: number
  rejectedRows: number
  overlaps: string[] // team names with existing records that would be replaced
  fatal: boolean
}

export interface ValidateInput {
  data: ProjectData
  version: QuestionnaireVersion
  measurement: Measurement
  recordType: RecordType
  table: RawTable
  mapping: Record<string, string> // source header -> field id
  meta: FileMeta
  replaceOverlaps: boolean
}

const isFormula = (v: unknown) => typeof v === 'object' && v !== null && '__formula' in (v as object)
const str = (v: unknown) => (v == null ? '' : String(v).trim())
const isNA = (v: unknown) => v == null || NA_TOKENS.includes(str(v).toLowerCase())

export const csvIssueReport = (issues: Issue[]) =>
  ['row,field,severity,reason', ...issues.map((i) => [i.row, i.field, i.severity, `"${i.reason.replace(/"/g, '""')}"`].join(','))].join('\r\n')

export function validateImport(i: ValidateInput): ValidationResult {
  const issues: Issue[] = []
  const add = (row: number, field: string, reason: string, severity: Issue['severity'] = 'error') => issues.push({ row, field, reason, severity })
  const { data, version, measurement, recordType, table, mapping, meta } = i
  const out: ValidationResult = { issues, responses: [], aggregates: [], totalRows: table.rows.length, rejectedRows: 0, overlaps: [], fatal: false }

  // File-level checks
  if (meta.schema && meta.schema !== SCHEMA_ID) add(0, 'schema', `Unknown schema "${meta.schema}". Expected "${SCHEMA_ID}".`)
  if (meta.schemaVersion != null && meta.schemaVersion !== SCHEMA_VERSION) add(0, 'schemaVersion', `Unsupported schema version ${meta.schemaVersion}. This app reads version ${SCHEMA_VERSION}.`)
  if (meta.recordType && meta.recordType !== recordType) add(0, 'recordType', `This file contains "${meta.recordType}" records, but you selected "${recordType}". Choose the matching record type.`)
  if (meta.projectId && meta.projectId !== data.project.id) add(0, 'projectId', 'This file was created for a different project.')
  if (meta.questionnaireVersionId && meta.questionnaireVersionId !== version.id) add(0, 'questionnaireVersionId', `This file was created for a different questionnaire version than the one used by "${measurement.name}" (version ${version.version}). Download a new template for this measurement.`)
  if (meta.measurementId && meta.measurementId !== measurement.id) add(0, 'measurementId', `This file was created for a different measurement than "${measurement.name}".`, 'warning')
  if (meta.measurementDate && !/^\d{4}-\d{2}-\d{2}$/.test(meta.measurementDate)) add(0, 'measurementDate', `Invalid date "${meta.measurementDate}". Use YYYY-MM-DD.`)

  const fields = fieldsFor(recordType, version)
  const byField: Record<string, string> = {}
  const used = new Set<string>()
  for (const [src, f] of Object.entries(mapping)) {
    if (!f) continue
    if (used.has(f)) add(0, src, `More than one source column is mapped to "${f}".`)
    used.add(f); byField[f] = src
  }
  for (const f of fields.filter((x) => x.required)) if (!byField[f.id]) add(0, f.id, `Required field "${f.label}" is not mapped to any column.`)
  if (recordType === 'responses' && !version.questions.some((q) => byField[q.id])) add(0, 'questions', 'No question columns are mapped.')
  if (recordType === 'aggregate' && !DIMENSIONS.some((d) => byField[d])) add(0, 'scores', 'No dimension score columns are mapped.')
  if (table.rows.length === 0) add(0, 'rows', 'The selected sheet or record set has no data rows.')
  if (issues.some((x) => x.severity === 'error' && x.row === 0)) { out.fatal = true; out.rejectedRows = out.totalRows; return out }
  if (recordType === 'responses') for (const q of version.questions) if (!byField[q.id]) add(0, q.id, `Question "${q.text}" is not mapped; its answers will be recorded as missing.`, 'warning')

  const teamBy = (v: string): Team | undefined => {
    const k = v.trim().toLowerCase()
    return data.teams.find((t) => measurement.teamIds.includes(t.id) && (t.name.toLowerCase() === k || t.id.toLowerCase() === k))
  }
  const seenTeams = new Set<string>()
  const seenResp = new Set<string>()
  const existingAliases = new Set(data.responses.filter((r) => r.measurementId === measurement.id).map((r) => `${r.teamId}|${r.respondent.toLowerCase()}`))
  const overlapTeams = new Set<string>()
  const rejected = new Set<number>()
  const reject = (row: number, field: string, reason: string) => { add(row, field, reason); rejected.add(row) }

  table.rows.forEach((raw, idx) => {
    const row = idx + 2 // spreadsheet-style: header is row 1
    const get = (f: string) => (byField[f] ? raw[byField[f]] : undefined)
    for (const f of Object.keys(byField)) if (isFormula(get(f))) { reject(row, f, 'Formulas are not accepted. Replace the cell with a plain value.'); return }
    const teamRaw = str(get('team'))
    if (!teamRaw) return reject(row, 'team', 'Team is required.')
    const team = teamBy(teamRaw)
    if (!team) return reject(row, 'team', `Unknown team "${teamRaw}". This measurement includes: ${data.teams.filter((t) => measurement.teamIds.includes(t.id)).map((t) => t.name).join(', ')}.`)

    if (recordType === 'responses') {
      const respondent = str(get('respondent'))
      if (!respondent) return reject(row, 'respondent', 'Respondent alias is required.')
      const key = `${team.id}|${respondent.toLowerCase()}`
      if (seenResp.has(key)) return reject(row, 'respondent', `Duplicate respondent "${respondent}" for team ${team.name} in this file.`)
      if (existingAliases.has(key)) return reject(row, 'respondent', `Respondent "${respondent}" already exists in this measurement for team ${team.name}.`)
      const answers: Record<string, number | null> = {}
      let bad = false
      for (const q of version.questions) {
        const v = get(q.id)
        if (isNA(v)) { answers[q.id] = null; continue }
        const n = typeof v === 'number' ? v : Number(str(v).replace(',', '.'))
        if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || n > 5) { add(row, q.id, `Invalid score "${str(v)}". Use a whole number from 1 to 5, or N/A.`); bad = true } else answers[q.id] = n
      }
      if (bad) { rejected.add(row); return }
      if (!Object.values(answers).some((x) => x !== null)) add(row, 'answers', 'This respondent has no valid answers; they will not count towards results.', 'warning')
      seenResp.add(key)
      if (data.aggregates.some((a) => a.measurementId === measurement.id && a.teamId === team.id)) overlapTeams.add(team.name)
      out.responses.push({ row, team, respondent, answers, comment: str(get('comment')) })
    } else {
      if (seenTeams.has(team.id)) return reject(row, 'team', `Team ${team.name} appears more than once in this file.`)
      const scores = {} as Record<Dimension, number | null>
      const counts = {} as Record<Dimension, number | null>
      let bad = false
      const nRaw = get('respondents')
      let n: number | null = null
      if (!isNA(nRaw)) {
        const x = typeof nRaw === 'number' ? nRaw : Number(str(nRaw))
        if (!Number.isInteger(x) || x < 0) { add(row, 'respondents', `Invalid respondent count "${str(nRaw)}". Use a whole number of 0 or more, or leave blank if unknown.`); bad = true }
        else if (team.eligible != null && x > team.eligible) { add(row, 'respondents', `Count ${x} is larger than the eligible population (${team.eligible}) for ${team.name}.`); bad = true }
        else n = x
      }
      for (const d of DIMENSIONS) {
        const v = get(d)
        counts[d] = n
        if (isNA(v)) { scores[d] = null; continue }
        const x = typeof v === 'number' ? v : Number(str(v).replace(',', '.'))
        if (!Number.isFinite(x) || x < 1 || x > 5) { add(row, d, `Invalid score "${str(v)}". Use a number from 1 to 5, or leave blank.`); bad = true } else scores[d] = x
      }
      if (bad) { rejected.add(row); return }
      if (!Object.values(scores).some((x) => x !== null)) return reject(row, 'scores', 'At least one dimension score is required.')
      seenTeams.add(team.id)
      const hasIndiv = data.responses.some((r) => r.measurementId === measurement.id && r.teamId === team.id)
      const hasAgg = data.aggregates.some((a) => a.measurementId === measurement.id && a.teamId === team.id)
      if (hasIndiv || hasAgg) overlapTeams.add(team.name)
      out.aggregates.push({ row, team, scores, counts, note: str(get('note')) })
    }
  })
  out.overlaps = [...overlapTeams]
  if (out.overlaps.length && !i.replaceOverlaps) {
    const set = new Set(out.overlaps)
    const keep = <T extends { row: number; team: Team }>(xs: T[]) => xs.filter((x) => {
      if (!set.has(x.team.name)) return true
      add(x.row, 'team', `Team ${x.team.name} already has ${recordType === 'responses' ? 'aggregate team results' : 'results'} for this measurement. Choose "replace existing" to overwrite them.`)
      rejected.add(x.row)
      return false
    })
    out.responses = keep(out.responses); out.aggregates = keep(out.aggregates)
  }
  out.rejectedRows = rejected.size
  return out
}

export const buildRecords = (v: ValidationResult, projectId: string, measurementId: string, batchId: string, t: string) => ({
  responses: v.responses.map((r): IndividualResponse => ({ id: `r_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`, projectId, measurementId, teamId: r.team.id, respondent: r.respondent, answers: r.answers, comment: r.comment, importBatchId: batchId, createdAt: t, updatedAt: t })),
  aggregates: v.aggregates.map((a): AggregateTeamResult => ({ id: `a_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`, projectId, measurementId, teamId: a.team.id, scores: a.scores, counts: a.counts, note: a.note, importBatchId: batchId, createdAt: t, updatedAt: t })),
})
