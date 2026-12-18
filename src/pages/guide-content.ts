/** Copy for the "How it works" page. Layout lives in Guide.tsx. */
export type StepId = 'measure' | 'find' | 'act' | 'repeat'

export interface GuideStep {
  id: StepId
  short: string
  title: string
  line: string
  body: string
  alt: string
}

export const GUIDE_INTRO = 'ChangeTrack helps a change lead see how people feel about a change at work, such as a new tool, and decide what to do next.'

export const STEPS: GuideStep[] = [
  { id: 'measure', short: 'Measure', title: 'Measure how teams feel about the change', line: 'Collect answers or team scores.',
    body: 'An assessment is a short ADKAR survey: 10 statements, each rated from 1 to 5. You can type in answers for people, enter scores per team, or import a file from Excel, CSV, JSON or XML.',
    alt: 'Example of an assessment: a statement with a 1 to 5 scale.' },
  { id: 'find', short: 'Find', title: 'Find where a team may be stuck', line: 'See the key finding and the heatmap.',
    body: 'Overview names the team and the stage that may be holding it back. Progress shows a heatmap of teams by stage. Click any cell to see the evidence: how people answered and what they wrote.',
    alt: 'Example of a key finding and a heatmap of three teams (Legal, Tax, Finance) by three stages (Awareness, Desire, Knowledge). Legal scores lowest at Desire.' },
  { id: 'act', short: 'Act', title: 'Plan what to do about it', line: 'Turn a finding into an action.',
    body: 'Each stage has a suggested action. Pick one, then give it an owner, a due date and a priority, so someone is responsible for it.',
    alt: 'Example of an action with an owner, a due date and a priority.' },
  { id: 'repeat', short: 'Measure again', title: 'Check what changed', line: 'Run the next assessment and compare.',
    body: 'Run another assessment later. The action then shows its score before and after. Next to it you see real tool adoption, so you can compare what people say with what they do.',
    alt: 'Example of a score going from 2.6 to 3.4 after an action, with a rising trend line.' },
]

export const ADKAR_INTRO = 'ADKAR is a model from Prosci that describes five stages people pass through in a change.'
export const ADKAR_WHY = 'Stages build on each other, so ChangeTrack looks for the first weak stage in order, not the lowest score. If people do not yet understand why the change happens, training will not help.'
/** Question ids from defaultQuestions(), one per stage. */
export const ADKAR_QUESTION_IDS = ['q_aw_1', 'q_de_2', 'q_kn_1', 'q_ab_1', 'q_re_2'] as const

export const DATA_POINTS = [
  'Your data stays in this browser. There is no server and there are no accounts.',
  'Make backups. Because data lives only here, clearing browser data would erase it.',
  'Every imported row is checked. Rows with problems are rejected and listed, so nothing is silently lost.',
]

export const TOC = [
  { id: 'measure', label: 'Measure' }, { id: 'find', label: 'Find' }, { id: 'act', label: 'Act' }, { id: 'repeat', label: 'Measure again' },
  { id: 'adkar', label: 'ADKAR in one minute' }, { id: 'data', label: 'Your data' }, { id: 'reading', label: 'How to read results' },
]
