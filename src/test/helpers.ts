import { DEFAULT_ANCHORS, defaultQuestions } from '../domain/defaults'
import type { AggregateTeamResult, IndividualResponse, Measurement, Project, ProjectData, QuestionnaireVersion, Team } from '../domain/types'

const t = '2026-01-01T00:00:00.000Z'
export const mkProject = (o: Partial<Project> = {}): Project => ({ id: 'p', name: 'P', goal: '', kind: 'custom', status: 'active', startDate: '', endDate: '', warningThreshold: 3, targetThreshold: 4, minGroupSize: 5, isDemo: false, createdAt: t, updatedAt: t, ...o })
export const mkTeam = (id: string, eligible: number | null = 10): Team => ({ id, projectId: 'p', name: id.toUpperCase(), eligible, archived: false, createdAt: t, updatedAt: t })
export const mkVersion = (id = 'v1', o: Partial<QuestionnaireVersion> = {}): QuestionnaireVersion => ({ id, projectId: 'p', version: 1, questions: defaultQuestions(), anchors: DEFAULT_ANCHORS, compatibleWith: [], createdAt: t, updatedAt: t, ...o })
export const mkMeasurement = (id: string, teamIds: string[], o: Partial<Measurement> = {}): Measurement => ({ id, projectId: 'p', name: id, date: '2026-02-01', status: 'completed', questionnaireVersionId: 'v1', teamIds, createdAt: t, updatedAt: t, ...o })
export const mkAgg = (m: string, team: string, s: number[], n: number | null): AggregateTeamResult => ({
  id: `${m}_${team}`, projectId: 'p', measurementId: m, teamId: team, note: '', createdAt: t, updatedAt: t,
  scores: { awareness: s[0], desire: s[1], knowledge: s[2], ability: s[3], reinforcement: s[4] },
  counts: { awareness: n, desire: n, knowledge: n, ability: n, reinforcement: n },
})
export const mkResp = (id: string, m: string, team: string, answers: Record<string, number | null>): IndividualResponse => ({ id, projectId: 'p', measurementId: m, teamId: team, respondent: id, answers, comment: '', createdAt: t, updatedAt: t })
export const mkData = (o: Partial<ProjectData> = {}): ProjectData => ({ project: mkProject(), teams: [], versions: [mkVersion()], measurements: [], responses: [], aggregates: [], metrics: [], observations: [], actions: [], batches: [], ...o })
