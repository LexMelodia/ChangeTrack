import {
  DIMENSIONS, type Action, type Dimension, type Measurement, type ProjectData, type QuestionnaireVersion, type Team,
} from './types'

export type DimScores = Record<Dimension, number | null>
export const emptyScores = (): DimScores => ({ awareness: null, desire: null, knowledge: null, ability: null, reinforcement: null })

export interface DimResult { score: number | null; n: number | null; suppressed: boolean }
export interface TeamResult {
  teamId: string
  source: 'individual' | 'aggregate' | 'none'
  respondents: number | null
  dims: Record<Dimension, DimResult>
}

export const isValidScore = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 1 && v <= 5
export const mean = (xs: number[]): number | null => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)

export const fmt = (x: number | null | undefined, digits = 1) => (x == null || Number.isNaN(x) ? 'N/A' : x.toFixed(digits))
export const fmtDelta = (x: number | null | undefined) => (x == null ? 'N/A' : `${x > 0.049999 ? '+' : x < -0.049999 ? '−' : ''}${Math.abs(x).toFixed(1)}`)
export const pct = (x: number | null) => (x == null ? 'N/A' : `${Math.round(x * 100)}%`)

export const versionOf = (d: ProjectData, m: Measurement): QuestionnaireVersion | undefined => d.versions.find((v) => v.id === m.questionnaireVersionId)

/** Two versions can be compared when they are the same or linked (directly or transitively) by an explicit mapping. */
export function versionsCompatible(versions: QuestionnaireVersion[], a: string, b: string): boolean {
  if (a === b) return true
  const seen = new Set([a])
  const queue = [a]
  while (queue.length) {
    const cur = queue.shift()!
    const links = new Set<string>(versions.find((v) => v.id === cur)?.compatibleWith ?? [])
    for (const v of versions) if (v.compatibleWith.includes(cur)) links.add(v.id)
    for (const l of links) if (!seen.has(l)) { if (l === b) return true; seen.add(l); queue.push(l) }
  }
  return false
}

export const compatibleMeasurements = (d: ProjectData, a: Measurement, b: Measurement) =>
  versionsCompatible(d.versions, a.questionnaireVersionId, b.questionnaireVersionId)

export function teamResult(d: ProjectData, m: Measurement, teamId: string): TeamResult {
  const min = d.project.minGroupSize
  const version = versionOf(d, m)
  const indiv = d.responses.filter((r) => r.measurementId === m.id && r.teamId === teamId)
  const dims = {} as Record<Dimension, DimResult>
  let source: TeamResult['source'] = 'none'
  let respondents: number | null = null
  if (indiv.length && version) {
    source = 'individual'
    respondents = indiv.filter((r) => version.questions.some((q) => isValidScore(r.answers[q.id]))).length
    for (const dim of DIMENSIONS) {
      const qs = version.questions.filter((q) => q.dimension === dim)
      const perPerson = indiv
        .map((r) => mean(qs.map((q) => r.answers[q.id]).filter(isValidScore)))
        .filter((x): x is number => x !== null)
      dims[dim] = { score: mean(perPerson), n: perPerson.length, suppressed: false }
    }
  } else {
    const agg = d.aggregates.find((a) => a.measurementId === m.id && a.teamId === teamId)
    if (agg) {
      source = 'aggregate'
      const known = DIMENSIONS.map((x) => agg.counts[x]).filter((c): c is number => c != null)
      respondents = known.length ? Math.max(...known) : null
      for (const dim of DIMENSIONS) {
        const s = agg.scores[dim]
        dims[dim] = { score: isValidScore(s) ? s : null, n: agg.counts[dim] ?? null, suppressed: false }
      }
    } else for (const dim of DIMENSIONS) dims[dim] = { score: null, n: null, suppressed: false }
  }
  for (const dim of DIMENSIONS) {
    const c = dims[dim]
    if (c.score !== null && c.n !== null && c.n < min) dims[dim] = { score: null, n: c.n, suppressed: true }
  }
  return { teamId, source, respondents, dims }
}

export const measurementTeams = (d: ProjectData, m: Measurement): Team[] => d.teams.filter((t) => m.teamIds.includes(t.id))

export interface ProjectDim { score: number | null; weighted: boolean; teams: number; suppressedTeams: number }
export interface ProjectResult { dims: Record<Dimension, ProjectDim>; overall: number | null; scores: DimScores }

export function projectResult(d: ProjectData, m: Measurement, teamIds?: string[]): ProjectResult {
  const teams = measurementTeams(d, m).filter((t) => !teamIds || teamIds.includes(t.id))
  const results = teams.map((t) => teamResult(d, m, t.id))
  const dims = {} as Record<Dimension, ProjectDim>
  const scores = emptyScores()
  for (const dim of DIMENSIONS) {
    const contrib = results.filter((r) => r.dims[dim].score !== null)
    const suppressedTeams = results.filter((r) => r.dims[dim].suppressed).length
    const weighted = contrib.length > 0 && contrib.every((r) => (r.dims[dim].n ?? 0) > 0)
    let score: number | null = null
    if (contrib.length) {
      if (weighted) {
        const total = contrib.reduce((s, r) => s + r.dims[dim].n!, 0)
        score = contrib.reduce((s, r) => s + r.dims[dim].score! * r.dims[dim].n!, 0) / total
      } else score = mean(contrib.map((r) => r.dims[dim].score!))
    }
    dims[dim] = { score, weighted, teams: contrib.length, suppressedTeams }
    scores[dim] = score
  }
  return { dims, overall: mean(Object.values(scores).filter((x): x is number => x !== null)), scores }
}

export interface Barrier { dimension: Dimension; score: number; provisional: boolean }

/** First dimension in ADKAR order at or below the warning threshold. Provisional if an earlier dimension has no score. */
export function findBarrier(scores: DimScores, warning: number): Barrier | null {
  let missingEarlier = false
  for (const dim of DIMENSIONS) {
    const s = scores[dim]
    if (s === null) { missingEarlier = true; continue }
    if (s <= warning) return { dimension: dim, score: s, provisional: missingEarlier }
  }
  return null
}

export interface TeamFinding {
  team: Team
  measurement: Measurement
  barrier: Barrier
  result: TeamResult
  baselineScore: number | null
  deltaComparable: boolean
}

export const completed = (d: ProjectData) =>
  d.measurements.filter((m) => m.status === 'completed').sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))

export function teamFindings(d: ProjectData, m: Measurement, baseline?: Measurement | null): TeamFinding[] {
  const out: TeamFinding[] = []
  for (const team of measurementTeams(d, m)) {
    const result = teamResult(d, m, team.id)
    const scores = emptyScores()
    for (const dim of DIMENSIONS) scores[dim] = result.dims[dim].score
    const barrier = findBarrier(scores, d.project.warningThreshold)
    if (!barrier) continue
    let baselineScore: number | null = null
    let deltaComparable = false
    if (baseline && baseline.id !== m.id) {
      deltaComparable = compatibleMeasurements(d, m, baseline)
      if (deltaComparable) baselineScore = teamResult(d, baseline, team.id).dims[barrier.dimension].score
    }
    out.push({ team, measurement: m, barrier, result, baselineScore, deltaComparable })
  }
  return out.sort((a, b) =>
    DIMENSIONS.indexOf(a.barrier.dimension) - DIMENSIONS.indexOf(b.barrier.dimension) ||
    a.barrier.score - b.barrier.score || a.team.name.localeCompare(b.team.name) || a.team.id.localeCompare(b.team.id))
}

/** Teams that have no flagged barrier but are hidden or incomplete, so "no barrier" is not read as readiness. */
export const hasSuppressedTeams = (d: ProjectData, m: Measurement) =>
  measurementTeams(d, m).some((t) => DIMENSIONS.some((dim) => teamResult(d, m, t.id).dims[dim].suppressed))

export function participation(d: ProjectData, m: Measurement) {
  let eligible = 0
  let responded = 0
  let unknown = 0
  for (const t of measurementTeams(d, m)) {
    const r = teamResult(d, m, t.id)
    if (t.eligible != null && r.respondents != null) { eligible += t.eligible; responded += r.respondents } else unknown++
  }
  return { eligible, responded, unknownTeams: unknown, rate: eligible > 0 ? responded / eligible : null }
}

export interface AdoptionValue { metricId: string; value: number | null; numerator: number | null; denominator: number | null }

export function adoption(d: ProjectData, m: Measurement, metricId: string, teamId?: string): AdoptionValue {
  const def = d.metrics.find((x) => x.id === metricId)
  const obs = d.observations.filter((o) => o.metricId === metricId && o.measurementId === m.id && (teamId ? o.teamId === teamId : true))
  if (def?.kind === 'value') {
    const vals = obs.map((o) => o.value).filter((v): v is number => v != null)
    return { metricId, value: vals.length ? vals.reduce((a, b) => a + b, 0) : null, numerator: null, denominator: null }
  }
  // Use team-level observations when scoped to a team or when any exist; otherwise a project-wide observation.
  const teamObs = obs.filter((o) => o.teamId !== null)
  const use = teamId ? obs : teamObs.length ? teamObs : obs
  const valid = use.filter((o) => o.numerator != null && o.denominator != null && o.denominator > 0)
  if (!valid.length) return { metricId, value: null, numerator: null, denominator: null }
  const num = valid.reduce((s, o) => s + o.numerator!, 0)
  const den = valid.reduce((s, o) => s + o.denominator!, 0)
  return { metricId, value: den > 0 ? num / den : null, numerator: num, denominator: den }
}

export const today = () => new Date().toISOString().slice(0, 10)
export const isOverdue = (a: Action, now = today()) => (a.status === 'planned' || a.status === 'in-progress') && !!a.dueDate && a.dueDate < now
export const openActions = (d: ProjectData) => d.actions.filter((a) => a.status === 'planned' || a.status === 'in-progress')

/** Distribution of valid answers (1..5) for a team/dimension at a measurement, from individual responses only. */
export function distribution(d: ProjectData, m: Measurement, teamId: string | null, dim: Dimension): number[] | null {
  const version = versionOf(d, m)
  if (!version) return null
  const rs = d.responses.filter((r) => r.measurementId === m.id && (!teamId || r.teamId === teamId))
  if (!rs.length) return null
  const bins = [0, 0, 0, 0, 0]
  for (const r of rs) for (const q of version.questions.filter((x) => x.dimension === dim)) {
    const v = r.answers[q.id]
    if (isValidScore(v)) bins[Math.min(4, Math.round(v) - 1)]++
  }
  return bins
}

export interface Review {
  actionId: string
  from: number | null
  to: number | null
  fromName: string
  toName: string
  comparable: boolean
  reason?: string
}

/** Compare the action's team/dimension between the last completed measurement before the action was created and its review measurement. */
export function reviewAction(d: ProjectData, a: Action): Review | null {
  if (!a.reviewMeasurementId || !a.dimension) return null
  const to = d.measurements.find((m) => m.id === a.reviewMeasurementId)
  if (!to) return null
  const created = a.createdAt.slice(0, 10)
  const before = completed(d).filter((m) => m.date <= created && m.id !== to.id).pop()
  if (!before) return { actionId: a.id, from: null, to: null, fromName: '', toName: to.name, comparable: false, reason: 'No earlier completed measurement to compare with.' }
  if (!compatibleMeasurements(d, before, to)) return { actionId: a.id, from: null, to: null, fromName: before.name, toName: to.name, comparable: false, reason: 'The questionnaire versions are not comparable.' }
  const pick = (m: Measurement) => {
    if (a.teamId) return teamResult(d, m, a.teamId).dims[a.dimension!].score
    return projectResult(d, m).scores[a.dimension!]
  }
  return { actionId: a.id, from: pick(before), to: pick(to), fromName: before.name, toName: to.name, comparable: true }
}
