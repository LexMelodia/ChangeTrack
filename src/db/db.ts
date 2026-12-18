import Dexie, { type Table } from 'dexie'
import type {
  Action, AggregateTeamResult, ColumnMapping, ImportBatch, IndividualResponse, Measurement, MetricDefinition,
  MetricObservation, Project, ProjectData, ProjectTemplate, QuestionnaireVersion, SavedView, Team,
} from '../domain/types'

export interface MetaRow { key: string; value: unknown }

export const SCHEMA_VERSION = 1

export class ChangeTrackDB extends Dexie {
  projects!: Table<Project, string>
  teams!: Table<Team, string>
  versions!: Table<QuestionnaireVersion, string>
  measurements!: Table<Measurement, string>
  responses!: Table<IndividualResponse, string>
  aggregates!: Table<AggregateTeamResult, string>
  metrics!: Table<MetricDefinition, string>
  observations!: Table<MetricObservation, string>
  actions!: Table<Action, string>
  batches!: Table<ImportBatch, string>
  views!: Table<SavedView, string>
  mappings!: Table<ColumnMapping, string>
  templates!: Table<ProjectTemplate, string>
  meta!: Table<MetaRow, string>

  constructor(name = 'changetrack') {
    super(name)
    this.version(SCHEMA_VERSION).stores({
      projects: 'id, status',
      teams: 'id, projectId',
      versions: 'id, projectId',
      measurements: 'id, projectId',
      responses: 'id, projectId, measurementId, teamId',
      aggregates: 'id, projectId, measurementId, teamId',
      metrics: 'id, projectId',
      observations: 'id, projectId, metricId, measurementId',
      actions: 'id, projectId, status',
      batches: 'id, projectId',
      views: 'id',
      mappings: 'id',
      templates: 'id',
      meta: 'key',
    })
  }
}

export const db = new ChangeTrackDB()

/** Names of tables that belong to a project (all keyed by projectId). */
export const PROJECT_TABLES = ['teams', 'versions', 'measurements', 'responses', 'aggregates', 'metrics', 'observations', 'actions', 'batches'] as const
export const ALL_TABLES = ['projects', ...PROJECT_TABLES, 'views', 'mappings', 'templates'] as const

export async function loadProjectData(projectId: string, database: ChangeTrackDB = db): Promise<ProjectData | null> {
  const project = await database.projects.get(projectId)
  if (!project) return null
  const by = <T,>(t: Table<T, string>) => t.where('projectId').equals(projectId).toArray()
  const [teams, versions, measurements, responses, aggregates, metrics, observations, actions, batches] = await Promise.all([
    by(database.teams), by(database.versions), by(database.measurements), by(database.responses), by(database.aggregates),
    by(database.metrics), by(database.observations), by(database.actions), by(database.batches),
  ])
  versions.sort((a, b) => a.version - b.version)
  return { project, teams, versions, measurements, responses, aggregates, metrics, observations, actions, batches }
}

export async function getMeta<T>(key: string, database: ChangeTrackDB = db): Promise<T | undefined> {
  return (await database.meta.get(key))?.value as T | undefined
}
export const setMeta = (key: string, value: unknown, database: ChangeTrackDB = db) => database.meta.put({ key, value })
