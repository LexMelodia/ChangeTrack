import { Link } from 'react-router-dom'
import { fmt, fmtDelta, type TeamFinding } from '../domain/calc'
import { DIMENSION_INFO, type Dimension, type Project } from '../domain/types'
import { Badge } from './kit'

export type Band = 'low' | 'mid' | 'high'
export const band = (s: number | null, p: Project): Band | null => (s === null ? null : s <= p.warningThreshold ? 'low' : s >= p.targetThreshold ? 'high' : 'mid')

export function BandBadge({ score, project }: { score: number | null; project: Project }) {
  const b = band(score, project)
  if (!b) return <Badge>No score</Badge>
  return b === 'low' ? <Badge tone="bad">▼ At or below {fmt(project.warningThreshold)}</Badge> : b === 'high' ? <Badge tone="good">✓ At target</Badge> : <Badge tone="warn">● Below target</Badge>
}

export const DeltaText = ({ delta }: { delta: number | null }) =>
  delta === null ? <span className="text-sub">no comparison</span> : <span className={delta > 0.049999 ? 'text-good' : delta < -0.049999 ? 'text-bad' : 'text-sub'}>{fmtDelta(delta)}</span>

export const findingTitle = (f: TeamFinding) => `${f.team.name}: possible barrier at ${DIMENSION_INFO[f.barrier.dimension].label}`

/** "1 team", "2 teams". Pass `plural` for irregular forms. */
export const plural = (n: number, word: string, many = word + 's') => `${n} ${n === 1 ? word : many}`

export const dimLabel = (d: Dimension | null) => (d ? DIMENSION_INFO[d].label : '—')

export const evidenceLink = (f: TeamFinding) => `/progress?m=${f.measurement.id}&cell=${f.team.id}:${f.barrier.dimension}`
export const actionLink = (teamId: string, dim: Dimension) => `/actions?new=1&team=${teamId}&dim=${dim}`

export const ISO = (d: string) => (d ? new Date(d + (d.length === 10 ? 'T00:00:00' : '')).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')

export const TextLink = ({ to, children }: { to: string; children: React.ReactNode }) => <Link to={to} className="font-medium text-accent hover:underline">{children}</Link>
