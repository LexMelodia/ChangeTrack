import { XMLBuilder } from 'fast-xml-parser'
import Papa from 'papaparse'
import { zipSync, strToU8 } from 'fflate'
import {
  completed, isOverdue, participation, projectResult, teamResult, today, versionOf,
} from '../domain/calc'
import { DIMENSIONS, type ProjectData } from '../domain/types'
import { safeCell } from './util'

export const DATASETS = {
  adkarResults: 'ADKAR results',
  teamResults: 'Team results',
  historical: 'Historical measurements',
  adoption: 'Adoption metrics',
  actions: 'Actions',
  configuration: 'Configuration',
  rawResponses: 'Raw pseudonymous responses',
} as const
export type DatasetKey = keyof typeof DATASETS

export interface ExportScope {
  projectIds: string[] // empty = all supplied
  teamId: string | null
  measurementId: string | null
  from: string
  to: string
}
export interface ExportOptions { datasets: DatasetKey[]; includeSuppressed: boolean; now?: Date }
export type Cell = string | number | null
export interface Dataset { key: DatasetKey; name: string; columns: string[]; rows: Cell[][] }
export interface ExportBundle {
  metadata: Record<string, unknown>
  datasets: Dataset[]
  suppressedOmitted: number
}

const r4 = (x: number | null) => (x == null ? null : Math.round(x * 10000) / 10000)

export function buildExport(all: ProjectData[], scope: ExportScope, opts: ExportOptions): ExportBundle {
  const projects = all.filter((d) => !scope.projectIds.length || scope.projectIds.includes(d.project.id))
  const inRange = (date: string) => (!scope.from || date >= scope.from) && (!scope.to || date <= scope.to)
  let suppressedOmitted = 0
  const sets: Record<DatasetKey, Dataset> = {
    adkarResults: { key: 'adkarResults', name: DATASETS.adkarResults, columns: ['project', 'measurement_id', 'measurement', 'date', 'questionnaire_version', 'dimension', 'score', 'teams_included', 'method', 'suppressed_teams_excluded'], rows: [] },
    teamResults: { key: 'teamResults', name: DATASETS.teamResults, columns: ['project', 'measurement_id', 'measurement', 'date', 'team_id', 'team', 'dimension', 'score', 'valid_n', 'source'], rows: [] },
    historical: { key: 'historical', name: DATASETS.historical, columns: ['project', 'measurement_id', 'measurement', 'date', 'status', 'questionnaire_version', 'teams', 'overall_score', 'participation_rate', 'eligible', 'responded'], rows: [] },
    adoption: { key: 'adoption', name: DATASETS.adoption, columns: ['project', 'measurement_id', 'measurement', 'date', 'metric', 'team', 'numerator', 'denominator', 'value', 'unit'], rows: [] },
    actions: { key: 'actions', name: DATASETS.actions, columns: ['project', 'action_id', 'title', 'team', 'dimension', 'owner', 'due_date', 'status', 'overdue', 'priority', 'description', 'expected_outcome', 'success_criterion', 'review_measurement'], rows: [] },
    configuration: { key: 'configuration', name: DATASETS.configuration, columns: ['project', 'kind', 'id', 'name', 'value', 'detail'], rows: [] },
    rawResponses: { key: 'rawResponses', name: DATASETS.rawResponses, columns: ['project', 'measurement_id', 'team', 'respondent', 'question_id', 'dimension', 'score'], rows: [] },
  }
  const versions = new Set<string>()
  for (const d of projects) {
    const pname = d.project.name
    const team = d.teams.find((t) => t.id === scope.teamId)
    const ms = completed(d).concat(d.measurements.filter((m) => m.status === 'draft')).filter((m) => (!scope.measurementId || m.id === scope.measurementId) && inRange(m.date))
    for (const m of ms) {
      const v = versionOf(d, m)
      if (v) versions.add(`${pname}: v${v.version}`)
      const teamIds = scope.teamId ? [scope.teamId] : undefined
      const pr = projectResult(d, m, teamIds)
      const part = participation(d, m)
      for (const dim of DIMENSIONS) {
        const x = pr.dims[dim]
        if (x.score == null && x.suppressedTeams === 0 && x.teams === 0) { sets.adkarResults.rows.push([pname, m.id, m.name, m.date, v?.version ?? null, dim, null, 0, '', 0]); continue }
        sets.adkarResults.rows.push([pname, m.id, m.name, m.date, v?.version ?? null, dim, r4(x.score), x.teams, x.score == null ? '' : x.weighted ? 'respondent-weighted mean of team scores' : 'unweighted mean of team scores', opts.includeSuppressed ? 0 : x.suppressedTeams])
      }
      sets.historical.rows.push([pname, m.id, m.name, m.date, m.status, v?.version ?? null, m.teamIds.length, r4(pr.overall), r4(part.rate), part.eligible, part.responded])
      for (const t of d.teams.filter((t) => m.teamIds.includes(t.id) && (!team || t.id === team.id))) {
        const tr = teamResult(d, m, t.id)
        for (const dim of DIMENSIONS) {
          const c = tr.dims[dim]
          if (c.suppressed) {
            suppressedOmitted++
            if (!opts.includeSuppressed) continue
            const raw = unsuppressed(d, m, t.id, dim)
            sets.teamResults.rows.push([pname, m.id, m.name, m.date, t.id, t.name, dim, r4(raw), c.n, tr.source])
            continue
          }
          sets.teamResults.rows.push([pname, m.id, m.name, m.date, t.id, t.name, dim, r4(c.score), c.n, tr.source])
        }
      }
      for (const met of d.metrics) {
        const obs = d.observations.filter((o) => o.metricId === met.id && o.measurementId === m.id && (!team || o.teamId === team.id))
        for (const o of obs) {
          const t = d.teams.find((x) => x.id === o.teamId)
          const val = met.kind === 'ratio' ? (o.denominator && o.denominator > 0 && o.numerator != null ? o.numerator / o.denominator : null) : o.value
          sets.adoption.rows.push([pname, m.id, m.name, m.date, met.name, t?.name ?? 'All teams', o.numerator, o.denominator, r4(val), met.kind === 'ratio' ? 'share (0–1)' : met.unit])
        }
      }
      if (opts.datasets.includes('rawResponses') && v) {
        for (const r of d.responses.filter((r) => r.measurementId === m.id && (!team || r.teamId === team.id))) {
          const tr = teamResult(d, m, r.teamId)
          if (!opts.includeSuppressed && DIMENSIONS.some((dim) => tr.dims[dim].suppressed)) continue
          const tn = d.teams.find((t) => t.id === r.teamId)?.name ?? r.teamId
          for (const q of v.questions) sets.rawResponses.rows.push([pname, m.id, tn, r.respondent, q.id, q.dimension, r.answers[q.id] ?? null])
        }
      }
    }
    for (const a of d.actions.filter((a) => (!team || a.teamId === team.id) && (!a.dueDate || inRange(a.dueDate) || (!scope.from && !scope.to)))) {
      sets.actions.rows.push([pname, a.id, a.title, d.teams.find((t) => t.id === a.teamId)?.name ?? '', a.dimension ?? '', a.owner, a.dueDate, a.status, isOverdue(a, (opts.now ?? new Date()).toISOString().slice(0, 10)) ? 'yes' : 'no', a.priority, a.description, a.expectedOutcome, a.successCriterion, d.measurements.find((m) => m.id === a.reviewMeasurementId)?.name ?? ''])
    }
    const cfg = sets.configuration.rows
    cfg.push([pname, 'project', d.project.id, d.project.name, d.project.kind, d.project.goal])
    for (const [k, val] of Object.entries({ warning_threshold: d.project.warningThreshold, target_threshold: d.project.targetThreshold, min_group_size: d.project.minGroupSize, start_date: d.project.startDate, end_date: d.project.endDate })) cfg.push([pname, 'setting', k, k, val as Cell, ''])
    for (const t of d.teams) cfg.push([pname, 'team', t.id, t.name, t.eligible, t.archived ? 'archived' : ''])
    const lastV = d.versions[d.versions.length - 1]
    for (const q of lastV?.questions ?? []) cfg.push([pname, 'question', q.id, q.text, q.dimension, `version ${lastV.version}`])
    for (const mt of d.metrics) cfg.push([pname, 'metric', mt.id, mt.name, mt.kind, mt.unit])
  }
  const chosen = opts.datasets.map((k) => sets[k])
  return {
    suppressedOmitted: opts.includeSuppressed ? 0 : suppressedOmitted,
    datasets: chosen,
    metadata: {
      schema: 'changetrack.export', schemaVersion: 1, exportedAt: (opts.now ?? new Date()).toISOString(),
      filters: { projects: projects.map((p) => p.project.name), team: projects.flatMap((p) => p.teams).find((t) => t.id === scope.teamId)?.name ?? 'All teams', measurement: scope.measurementId ?? 'All measurements', from: scope.from || null, to: scope.to || null },
      questionnaireVersions: [...versions],
      units: 'Scores are on a 1–5 scale (score points); adoption ratios are shares between 0 and 1; deltas are score points.',
      validCounts: Object.fromEntries(chosen.map((d) => [d.name, d.rows.length])),
      calculationMethod: 'Individual dimension score = mean of valid answered items (N/A excluded). Team score = mean of valid individual dimension scores. Project score = respondent-weighted mean of team scores when every contributing count is known, otherwise unweighted team mean. Missing values are exported as empty and never treated as zero. Values are unrounded (4 decimals).',
      privacy: `Small groups below the minimum group size are ${opts.includeSuppressed ? 'INCLUDED at your request' : `omitted (${suppressedOmitted} team/dimension results)`}. Suppression reduces but does not eliminate disclosure risk; data is stored locally in your browser.`,
      rawResponsesIncluded: opts.datasets.includes('rawResponses'),
    },
  }
}

// Unsuppressed score (only used when the user explicitly includes small groups).
function unsuppressed(d: ProjectData, m: import('../domain/types').Measurement, teamId: string, dim: (typeof DIMENSIONS)[number]): number | null {
  const copy = { ...d, project: { ...d.project, minGroupSize: 0 } }
  return teamResult(copy, m, teamId).dims[dim].score
}

export const metadataRows = (b: ExportBundle): [string, string][] => Object.entries(b.metadata).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)])

const csvOf = (columns: string[], rows: Cell[][]) =>
  Papa.unparse({ fields: columns, data: rows.map((r) => r.map((c) => (c === null ? '' : safeCell(c)))) }, { newline: '\r\n' })

export const toCsvDataset = (b: ExportBundle, key: DatasetKey) => {
  const ds = b.datasets.find((d) => d.key === key)
  if (!ds) throw new Error('Dataset not selected.')
  return '\uFEFF' + csvOf(ds.columns, ds.rows)
}

export function toCsvZip(b: ExportBundle): Uint8Array {
  const files: Record<string, Uint8Array> = {}
  for (const d of b.datasets) files[`${d.key}.csv`] = strToU8('\uFEFF' + csvOf(d.columns, d.rows))
  files['metadata.csv'] = strToU8('\uFEFF' + csvOf(['key', 'value'], metadataRows(b)))
  return zipSync(files)
}

export function toJsonExport(b: ExportBundle): string {
  return JSON.stringify({
    ...b.metadata,
    datasets: Object.fromEntries(b.datasets.map((d) => [d.key, { name: d.name, columns: d.columns, rows: d.rows.map((r) => Object.fromEntries(d.columns.map((c, i) => [c, r[i]]))) }])),
  }, null, 2)
}

export function toXmlExport(b: ExportBundle): string {
  const doc = {
    '?xml': { '@_version': '1.0', '@_encoding': 'UTF-8' },
    changetrackExport: {
      '@_schema': 'changetrack.export', '@_schemaVersion': 1, '@_exportedAt': String(b.metadata.exportedAt),
      metadata: { item: metadataRows(b).map(([k, v]) => ({ '@_key': k, '#text': v })) },
      dataset: b.datasets.map((d) => ({
        '@_key': d.key, '@_name': d.name,
        row: d.rows.map((r) => ({ field: d.columns.map((c, i) => (r[i] === null ? { '@_name': c, '@_missing': 'true' } : { '@_name': c, '#text': r[i] })) })),
      })),
    },
  }
  return new XMLBuilder({ ignoreAttributes: false, format: true, suppressEmptyNode: true, suppressBooleanAttributes: false }).build(doc)
}

export async function toXlsxExport(b: ExportBundle): Promise<Uint8Array> {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  wb.creator = 'ChangeTrack'
  const meta = wb.addWorksheet('Metadata')
  meta.columns = [{ header: 'Key', width: 26 }, { header: 'Value', width: 110 }]
  meta.getRow(1).font = { bold: true }
  metadataRows(b).forEach(([k, v]) => meta.addRow([k, safeCell(v)]))
  for (const d of b.datasets) {
    const ws = wb.addWorksheet(d.name.slice(0, 31))
    ws.columns = d.columns.map((c) => ({ header: c, key: c, width: Math.max(14, Math.min(40, c.length + 6)) }))
    ws.views = [{ state: 'frozen', ySplit: 1 }]
    ws.getRow(1).font = { bold: true }
    d.rows.forEach((r) => ws.addRow(r.map((c) => (typeof c === 'string' ? safeCell(c) : c))))
  }
  return new Uint8Array((await wb.xlsx.writeBuffer()) as ArrayBuffer)
}

export const todayStamp = () => today()
