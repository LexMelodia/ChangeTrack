export const DIMENSIONS = ['awareness', 'desire', 'knowledge', 'ability', 'reinforcement'] as const
export type Dimension = (typeof DIMENSIONS)[number]

export const DIMENSION_INFO: Record<Dimension, { label: string; letter: string; definition: string }> = {
  awareness: { label: 'Awareness', letter: 'A', definition: 'People understand why the change is happening.' },
  desire: { label: 'Desire', letter: 'D', definition: 'People are willing to take part in the change.' },
  knowledge: { label: 'Knowledge', letter: 'K', definition: 'People know how to change and what is expected.' },
  ability: { label: 'Ability', letter: 'A', definition: 'People can put what they know into practice.' },
  reinforcement: { label: 'Reinforcement', letter: 'R', definition: 'New ways of working are supported and sustained.' },
}

export type ProjectKind = 'ai-adoption' | 'software-rollout' | 'process-change' | 'organisational-change' | 'skills-development' | 'custom'
export const PROJECT_KINDS: Record<ProjectKind, string> = {
  'ai-adoption': 'AI adoption',
  'software-rollout': 'Software rollout',
  'process-change': 'Process change',
  'organisational-change': 'Organisational change',
  'skills-development': 'Skills development',
  custom: 'Custom',
}

export interface Project {
  id: string
  name: string
  goal: string
  kind: ProjectKind
  status: 'active' | 'archived'
  startDate: string
  endDate: string
  warningThreshold: number
  targetThreshold: number
  minGroupSize: number
  isDemo: boolean
  createdAt: string
  updatedAt: string
}

export interface Team {
  id: string
  projectId: string
  name: string
  eligible: number | null
  archived: boolean
  createdAt: string
  updatedAt: string
}

export interface Question {
  id: string
  dimension: Dimension
  text: string
}

export interface QuestionnaireVersion {
  id: string
  projectId: string
  version: number
  questions: Question[]
  anchors: string[] // five labels for scores 1..5
  compatibleWith: string[] // explicit mapping to earlier version ids
  createdAt: string
  updatedAt: string
}

export interface Measurement {
  id: string
  projectId: string
  name: string
  date: string
  status: 'draft' | 'completed'
  questionnaireVersionId: string
  teamIds: string[]
  createdAt: string
  updatedAt: string
}

export interface IndividualResponse {
  id: string
  projectId: string
  measurementId: string
  teamId: string
  respondent: string
  answers: Record<string, number | null>
  comment: string
  importBatchId?: string
  createdAt: string
  updatedAt: string
}

export interface AggregateTeamResult {
  id: string
  projectId: string
  measurementId: string
  teamId: string
  scores: Record<Dimension, number | null>
  counts: Record<Dimension, number | null>
  note: string
  importBatchId?: string
  createdAt: string
  updatedAt: string
}

export interface MetricDefinition {
  id: string
  projectId: string
  name: string
  kind: 'ratio' | 'value'
  unit: string
  description: string
  createdAt: string
  updatedAt: string
}

export interface MetricObservation {
  id: string
  projectId: string
  metricId: string
  measurementId: string | null
  teamId: string | null
  date: string
  numerator: number | null
  denominator: number | null
  value: number | null
  createdAt: string
  updatedAt: string
}

export type ActionStatus = 'planned' | 'in-progress' | 'completed' | 'cancelled'
export const ACTION_STATUS: Record<ActionStatus, string> = { planned: 'Planned', 'in-progress': 'In progress', completed: 'Completed', cancelled: 'Cancelled' }

export interface Action {
  id: string
  projectId: string
  title: string
  teamId: string | null
  dimension: Dimension | null
  owner: string
  dueDate: string
  status: ActionStatus
  priority: 'low' | 'medium' | 'high'
  description: string
  expectedOutcome: string
  successCriterion: string
  reviewMeasurementId: string | null
  completedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface ImportBatch {
  id: string
  projectId: string
  fileName: string
  format: string
  recordType: 'responses' | 'aggregate'
  measurementId: string
  createdMeasurement: boolean
  created: { table: 'responses' | 'aggregates'; id: string; updatedAt: string }[]
  replaced: { table: 'responses' | 'aggregates'; record: IndividualResponse | AggregateTeamResult }[]
  rejected: number
  status: 'applied' | 'undone'
  createdAt: string
}

export interface SavedView {
  id: string
  name: string
  path: string
  createdAt: string
}

export interface ColumnMapping {
  id: string
  name: string
  recordType: 'responses' | 'aggregate'
  map: Record<string, string> // source header -> canonical field
  createdAt: string
}

export interface ProjectTemplate {
  id: string
  name: string
  kind: ProjectKind
  goal: string
  teams: { name: string; eligible: number | null }[]
  questionnaire: { questions: Question[]; anchors: string[] }
  metrics: { name: string; kind: 'ratio' | 'value'; unit: string; description: string }[]
  warningThreshold: number
  targetThreshold: number
  minGroupSize: number
  createdAt: string
}

export interface ProjectData {
  project: Project
  teams: Team[]
  versions: QuestionnaireVersion[]
  measurements: Measurement[]
  responses: IndividualResponse[]
  aggregates: AggregateTeamResult[]
  metrics: MetricDefinition[]
  observations: MetricObservation[]
  actions: Action[]
  batches: ImportBatch[]
}

export const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`
export const nowIso = () => new Date().toISOString()
