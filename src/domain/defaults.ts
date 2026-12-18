import { newId, nowIso, type Dimension, type MetricDefinition, type Question } from './types'

export const DEFAULT_ANCHORS = ['Strongly disagree', 'Disagree', 'Neutral', 'Agree', 'Strongly agree']

const q = (id: string, dimension: Dimension, text: string): Question => ({ id, dimension, text })

/** Ten original statements, two per dimension. */
export const defaultQuestions = (): Question[] => [
  q('q_aw_1', 'awareness', 'I understand why this change is being made.'),
  q('q_aw_2', 'awareness', 'I know how this change affects the work of my team.'),
  q('q_de_1', 'desire', 'I want to take part in making this change work.'),
  q('q_de_2', 'desire', 'I can see a personal or team benefit from this change.'),
  q('q_kn_1', 'knowledge', 'I know what I am expected to do differently.'),
  q('q_kn_2', 'knowledge', 'I have received the guidance or training I need.'),
  q('q_ab_1', 'ability', 'I can apply the new way of working in my daily tasks.'),
  q('q_ab_2', 'ability', 'I have enough time and support to practise the new way of working.'),
  q('q_re_1', 'reinforcement', 'My manager and colleagues encourage the new way of working.'),
  q('q_re_2', 'reinforcement', 'I get useful feedback on how well I am adapting.'),
]

export const defaultMetrics = (projectId: string, kind: string): MetricDefinition[] => {
  const t = nowIso()
  const mk = (name: string, k: 'ratio' | 'value', unit: string, description: string): MetricDefinition => ({
    id: newId('met'), projectId, name, kind: k, unit, description, createdAt: t, updatedAt: t,
  })
  if (kind === 'ai-adoption') return [mk('Weekly active users', 'ratio', 'people', 'People who used the tool at least once in the week, out of eligible people.')]
  if (kind === 'software-rollout') return [mk('Active accounts', 'ratio', 'accounts', 'Accounts used in the period, out of licensed accounts.')]
  if (kind === 'skills-development') return [mk('Training completed', 'ratio', 'people', 'People who completed training, out of those invited.')]
  return [mk('Adopters', 'ratio', 'people', 'People using the new way of working, out of eligible people.')]
}

export interface SuggestionTemplate {
  dimension: Dimension
  title: string
  rationale: string
  description: string
  expectedOutcome: string
  successCriterion: string
}

export const SUGGESTIONS: SuggestionTemplate[] = [
  { dimension: 'awareness', title: 'Explain the rationale for the change', rationale: 'Awareness is at or below the warning threshold, so people may not yet understand why the change is happening.', description: 'Share a short note and hold a Q&A that explains why the change is needed and what is not changing.', expectedOutcome: 'People can describe the reason for the change in their own words.', successCriterion: 'Awareness score reaches the target at the next measurement.' },
  { dimension: 'desire', title: 'Discuss concerns and benefits with the team', rationale: 'Desire is at or below the warning threshold. A facilitated conversation can surface concerns and benefits that the numbers alone cannot explain.', description: 'Run a facilitated session to collect concerns and discuss concrete benefits; record what is raised.', expectedOutcome: 'Concerns are documented and each has a named response.', successCriterion: 'Desire score reaches the target at the next measurement.' },
  { dimension: 'knowledge', title: 'Provide targeted training', rationale: 'Knowledge is at or below the warning threshold, which can indicate unmet training needs.', description: 'Offer short, role-specific training that covers what people are expected to do differently.', expectedOutcome: 'People know what is expected of them and where to find help.', successCriterion: 'Knowledge score reaches the target at the next measurement.' },
  { dimension: 'ability', title: 'Run guided practice sessions', rationale: 'Ability is at or below the warning threshold, so people may need supported practice with real tasks.', description: 'Schedule hands-on sessions using real work examples, with a coach available.', expectedOutcome: 'People complete real tasks with the new way of working.', successCriterion: 'Ability score reaches the target at the next measurement.' },
  { dimension: 'reinforcement', title: 'Set up follow-up and feedback', rationale: 'Reinforcement is at or below the warning threshold, so new habits may not be supported over time.', description: 'Agree regular check-ins and feedback routines with team leads.', expectedOutcome: 'Managers give regular feedback on the new way of working.', successCriterion: 'Reinforcement score reaches the target at the next measurement.' },
]
