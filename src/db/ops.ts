import { db, loadProjectData } from './db'
import { deleteProjectRecords } from './demo'
import { DEFAULT_ANCHORS, defaultMetrics, defaultQuestions } from '../domain/defaults'
import {
  DIMENSIONS, newId, nowIso, type Action, type AggregateTeamResult, type Dimension, type IndividualResponse, type Measurement,
  type MetricObservation, type Project, type ProjectKind, type ProjectTemplate, type Question, type QuestionnaireVersion, type Team,
} from '../domain/types'

export interface NewProjectInput {
  name: string; goal: string; kind: ProjectKind
  teams: { name: string; eligible: number | null }[]
  template?: ProjectTemplate | null
}

export async function createProject(i: NewProjectInput): Promise<string> {
  const t = nowIso()
  const id = newId('prj')
  const tpl = i.template
  const project: Project = {
    id, name: i.name.trim(), goal: i.goal.trim(), kind: tpl?.kind ?? i.kind, status: 'active', startDate: t.slice(0, 10), endDate: '',
    warningThreshold: tpl?.warningThreshold ?? 3, targetThreshold: tpl?.targetThreshold ?? 4, minGroupSize: tpl?.minGroupSize ?? 5, isDemo: false, createdAt: t, updatedAt: t,
  }
  const teams: Team[] = i.teams.filter((x) => x.name.trim()).map((x) => ({ id: newId('team'), projectId: id, name: x.name.trim(), eligible: x.eligible, archived: false, createdAt: t, updatedAt: t }))
  const version: QuestionnaireVersion = {
    id: newId('qv'), projectId: id, version: 1, questions: tpl?.questionnaire.questions ?? defaultQuestions(), anchors: tpl?.questionnaire.anchors ?? DEFAULT_ANCHORS,
    compatibleWith: [], createdAt: t, updatedAt: t,
  }
  const metrics = tpl?.metrics.length
    ? tpl.metrics.map((m) => ({ id: newId('met'), projectId: id, ...m, createdAt: t, updatedAt: t }))
    : defaultMetrics(id, project.kind)
  await db.transaction('rw', db.tables, async () => {
    await db.projects.add(project); await db.teams.bulkAdd(teams); await db.versions.add(version); await db.metrics.bulkAdd(metrics)
  })
  return id
}

export const updateProject = (id: string, patch: Partial<Project>) => db.projects.update(id, { ...patch, updatedAt: nowIso() })
export const deleteProject = (id: string) => db.transaction('rw', db.tables, () => deleteProjectRecords(id))

export async function saveTeam(projectId: string, team: Partial<Team> & { name: string }) {
  const t = nowIso()
  if (team.id) await db.teams.update(team.id, { ...team, updatedAt: t })
  else await db.teams.add({ id: newId('team'), projectId, name: team.name.trim(), eligible: team.eligible ?? null, archived: false, createdAt: t, updatedAt: t })
}

export async function publishQuestionnaire(projectId: string, questions: Question[], anchors: string[], comparable: boolean): Promise<void> {
  const d = (await loadProjectData(projectId))!
  const prev = d.versions[d.versions.length - 1]
  const t = nowIso()
  await db.versions.add({ id: newId('qv'), projectId, version: (prev?.version ?? 0) + 1, questions, anchors, compatibleWith: comparable && prev ? [prev.id] : [], createdAt: t, updatedAt: t })
}

export async function createMeasurement(i: { projectId: string; name: string; date: string; teamIds: string[]; versionId: string }): Promise<Measurement> {
  const t = nowIso()
  const m: Measurement = { id: newId('msr'), projectId: i.projectId, name: i.name.trim(), date: i.date, status: 'draft', questionnaireVersionId: i.versionId, teamIds: i.teamIds, createdAt: t, updatedAt: t }
  await db.measurements.add(m)
  return m
}
export const updateMeasurement = (id: string, patch: Partial<Measurement>) => db.measurements.update(id, { ...patch, updatedAt: nowIso() })
export const deleteMeasurement = (id: string) => db.transaction('rw', db.tables, async () => {
  await db.responses.where('measurementId').equals(id).delete()
  await db.aggregates.where('measurementId').equals(id).delete()
  await db.observations.where('measurementId').equals(id).modify({ measurementId: null })
  await db.actions.where('reviewMeasurementId').equals(id).modify({ reviewMeasurementId: null })
  await db.measurements.delete(id)
})

export async function addResponse(i: { projectId: string; measurementId: string; teamId: string; respondent: string; answers: Record<string, number | null>; comment: string }) {
  const t = nowIso()
  const hasAgg = await db.aggregates.where('measurementId').equals(i.measurementId).filter((a) => a.teamId === i.teamId).count()
  if (hasAgg) throw new Error('This team already has aggregate scores for this measurement. Remove or replace them first.')
  const dup = await db.responses.where('measurementId').equals(i.measurementId).filter((r) => r.teamId === i.teamId && r.respondent.toLowerCase() === i.respondent.toLowerCase()).count()
  if (dup) throw new Error(`Respondent "${i.respondent}" already exists for this team.`)
  const r: IndividualResponse = { id: newId('r'), ...i, createdAt: t, updatedAt: t }
  await db.responses.add(r)
}
export const deleteResponse = (id: string) => db.responses.delete(id)

export async function saveAggregate(i: { projectId: string; measurementId: string; teamId: string; scores: Record<Dimension, number | null>; respondents: number | null; note?: string; replaceIndividual?: boolean }) {
  const t = nowIso()
  await db.transaction('rw', db.tables, async () => {
    const indiv = await db.responses.where('measurementId').equals(i.measurementId).filter((r) => r.teamId === i.teamId).toArray()
    if (indiv.length && !i.replaceIndividual) throw new Error('This team has individual responses for this measurement. Replace them explicitly to enter aggregate scores.')
    if (indiv.length) await db.responses.bulkDelete(indiv.map((r) => r.id))
    const old = await db.aggregates.where('measurementId').equals(i.measurementId).filter((a) => a.teamId === i.teamId).first()
    const counts = Object.fromEntries(DIMENSIONS.map((d) => [d, i.respondents])) as Record<Dimension, number | null>
    const rec: AggregateTeamResult = { id: old?.id ?? newId('a'), projectId: i.projectId, measurementId: i.measurementId, teamId: i.teamId, scores: i.scores, counts, note: i.note ?? old?.note ?? '', createdAt: old?.createdAt ?? t, updatedAt: t }
    await db.aggregates.put(rec)
  })
}
export const deleteAggregate = (id: string) => db.aggregates.delete(id)

export async function saveObservation(o: Omit<MetricObservation, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) {
  const t = nowIso()
  const existing = await db.observations.where('metricId').equals(o.metricId).filter((x) => x.measurementId === o.measurementId && x.teamId === o.teamId).first()
  await db.observations.put({ ...o, id: o.id ?? existing?.id ?? newId('obs'), createdAt: existing?.createdAt ?? t, updatedAt: t })
}

export async function saveAction(a: Partial<Action> & { projectId: string; title: string }) {
  const t = nowIso()
  const old = a.id ? await db.actions.get(a.id) : undefined
  const status = a.status ?? old?.status ?? 'planned'
  const completedAt = status === 'completed' ? (old?.completedAt ?? t.slice(0, 10)) : null
  const rec: Action = {
    teamId: null, dimension: null, owner: '', dueDate: '', priority: 'medium', description: '', expectedOutcome: '', successCriterion: '', reviewMeasurementId: null,
    ...old, ...a, id: a.id ?? newId('act'), status, completedAt, createdAt: old?.createdAt ?? t, updatedAt: t,
  }
  await db.actions.put(rec)
  return rec
}
export const deleteAction = (id: string) => db.actions.delete(id)

export async function saveProjectAsTemplate(projectId: string, name: string) {
  const d = (await loadProjectData(projectId))!
  const v = d.versions[d.versions.length - 1]
  const tpl: ProjectTemplate = {
    id: newId('tpl'), name: name.trim(), kind: d.project.kind, goal: d.project.goal,
    teams: d.teams.filter((t) => !t.archived).map((t) => ({ name: t.name, eligible: t.eligible })),
    questionnaire: { questions: v.questions, anchors: v.anchors },
    metrics: d.metrics.map((m) => ({ name: m.name, kind: m.kind, unit: m.unit, description: m.description })),
    warningThreshold: d.project.warningThreshold, targetThreshold: d.project.targetThreshold, minGroupSize: d.project.minGroupSize, createdAt: nowIso(),
  }
  await db.templates.add(tpl)
}

export const newQuestionId = () => newId('q')
