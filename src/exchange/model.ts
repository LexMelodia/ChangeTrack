import { DIMENSIONS, DIMENSION_INFO, type Dimension, type QuestionnaireVersion } from '../domain/types'

export const SCHEMA_ID = 'changetrack.interchange'
export const SCHEMA_VERSION = 1
export type RecordType = 'responses' | 'aggregate'
export type Format = 'xlsx' | 'csv' | 'json' | 'xml'

export const LIMITS = { maxBytes: 10 * 1024 * 1024, maxRecords: 20000, maxColumns: 200 }
export const NA_TOKENS = ['', 'n/a', 'na', 'n.a.', '-', '—', 'null']

export interface FileMeta {
  schema?: string
  schemaVersion?: number
  recordType?: string
  projectId?: string
  questionnaireVersionId?: string
  measurementId?: string
  measurementDate?: string
}

export interface FieldDef { id: string; label: string; required: boolean; aliases: string[] }

export const SHEET_NAME: Record<RecordType, string> = { responses: 'Responses', aggregate: 'Team Results' }

export function fieldsFor(type: RecordType, version: QuestionnaireVersion): FieldDef[] {
  if (type === 'responses') {
    return [
      { id: 'team', label: 'Team', required: true, aliases: ['team name', 'group', 'department', 'unit'] },
      { id: 'respondent', label: 'Respondent alias', required: true, aliases: ['respondent id', 'alias', 'participant', 'pseudonym', 'id'] },
      ...version.questions.map((q) => ({ id: q.id, label: q.text, required: false, aliases: [] as string[] })),
      { id: 'comment', label: 'Comment', required: false, aliases: ['comments', 'notes', 'free text'] },
    ]
  }
  return [
    { id: 'team', label: 'Team', required: true, aliases: ['team name', 'group', 'department', 'unit'] },
    { id: 'respondents', label: 'Valid respondents', required: false, aliases: ['n', 'count', 'valid respondents', 'respondent count', 'responses'] },
    ...DIMENSIONS.map((d: Dimension) => ({ id: d, label: DIMENSION_INFO[d].label, required: false, aliases: [`${d} score`, `${DIMENSION_INFO[d].label} score`] })),
    { id: 'note', label: 'Note', required: false, aliases: ['notes', 'comment', 'comments'] },
  ]
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

/** Exact stable-ID matches first, then unambiguous aliases. */
export function suggestMapping(headers: string[], fields: FieldDef[]): Record<string, string> {
  const out: Record<string, string> = {}
  const taken = new Set<string>()
  for (const h of headers) {
    const f = fields.find((x) => x.id === h.trim())
    if (f && !taken.has(f.id)) { out[h] = f.id; taken.add(f.id) }
  }
  for (const h of headers) {
    if (out[h]) continue
    const candidates = fields.filter((f) => !taken.has(f.id) && [f.id, f.label, ...f.aliases].some((a) => norm(a) === norm(h)))
    if (candidates.length === 1) { out[h] = candidates[0].id; taken.add(candidates[0].id) } else out[h] = ''
  }
  return out
}

export class ImportError extends Error {}

export const instructionLines = (type: RecordType): string[] => [
  'ChangeTrack import template (schema ' + SCHEMA_ID + ' v' + SCHEMA_VERSION + ').',
  type === 'responses'
    ? 'Responses: one row per respondent. Use a pseudonymous alias, not a real name or e-mail address.'
    : 'Team results: one row per team with dimension scores (1–5, decimals allowed) and the number of valid respondents if known.',
  type === 'responses' ? 'Answer each question with a whole number from 1 to 5, or N/A (or leave blank) if not answered.' : 'Leave a score or the respondent count blank if it is unknown. Do not enter 0 for missing values.',
  'Do not rename the column headers: they are stable IDs used to match your data.',
  'Teams must match the team names listed in the Reference Data (or JSON/XML "teams") section.',
  'Nothing is saved until you review the preview and confirm the import.',
]
