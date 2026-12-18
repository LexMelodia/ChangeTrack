import { describe, expect, it } from 'vitest'
import { adoption, findBarrier, fmt, fmtDelta, isOverdue, projectResult, teamFindings, teamResult, versionsCompatible, emptyScores, participation } from './calc'
import { mkAgg, mkData, mkMeasurement, mkProject, mkResp, mkTeam, mkVersion } from '../test/helpers'
import type { Action } from './types'

const answersAll = (v: number | null) => Object.fromEntries(['q_aw_1', 'q_aw_2', 'q_de_1', 'q_de_2', 'q_kn_1', 'q_kn_2', 'q_ab_1', 'q_ab_2', 'q_re_1', 'q_re_2'].map((k) => [k, v]))

describe('individual and team scores', () => {
  it('averages valid items, excludes N/A, and marks missing dimensions unavailable', () => {
    const m = mkMeasurement('m', ['a'])
    const d = mkData({
      project: mkProject({ minGroupSize: 1 }), teams: [mkTeam('a')], measurements: [m],
      responses: [
        mkResp('r1', 'm', 'a', { ...answersAll(4), q_aw_1: 5, q_aw_2: null, q_de_1: null, q_de_2: null }),
        mkResp('r2', 'm', 'a', { ...answersAll(2) }),
      ],
    })
    const r = teamResult(d, m, 'a')
    // r1 awareness = 5 (one valid item); r2 = 2 â†’ team mean 3.5, n=2
    expect(r.dims.awareness.score).toBe(3.5)
    expect(r.dims.awareness.n).toBe(2)
    // desire: only r2 valid
    expect(r.dims.desire.score).toBe(2)
    expect(r.dims.desire.n).toBe(1)
  })
  it('returns unavailable when no valid items exist', () => {
    const m = mkMeasurement('m', ['a'])
    const d = mkData({ teams: [mkTeam('a')], measurements: [m], responses: [mkResp('r', 'm', 'a', answersAll(null))] })
    expect(teamResult(d, m, 'a').dims.awareness.score).toBeNull()
  })
})

describe('thresholds and barriers', () => {
  it('flags at the boundary (<= warning) and not above', () => {
    expect(findBarrier({ ...emptyScores(), awareness: 4, desire: 3 }, 3)?.dimension).toBe('desire')
    expect(findBarrier({ ...emptyScores(), awareness: 4, desire: 3.01 }, 3)).toBeNull()
  })
  it('picks the earliest dimension in ADKAR order, not the lowest score', () => {
    const b = findBarrier({ awareness: 3.0, desire: 4, knowledge: 1.5, ability: 4, reinforcement: 4 }, 3)
    expect(b?.dimension).toBe('awareness')
  })
  it('is provisional when an earlier dimension is missing', () => {
    const b = findBarrier({ awareness: null, desire: 4, knowledge: 2.5, ability: 4, reinforcement: 4 }, 3)
    expect(b).toMatchObject({ dimension: 'knowledge', provisional: true })
  })
})

describe('project aggregation', () => {
  const teams = [mkTeam('a'), mkTeam('b')]
  const m = mkMeasurement('m', ['a', 'b'])
  it('weights by valid counts when all are known', () => {
    const d = mkData({ teams, measurements: [m], aggregates: [mkAgg('m', 'a', [4, 4, 4, 4, 4], 30), mkAgg('m', 'b', [2, 2, 2, 2, 2], 10)] })
    const r = projectResult(d, m)
    expect(r.dims.awareness.weighted).toBe(true)
    expect(r.scores.awareness).toBeCloseTo(3.5, 10)
  })
  it('falls back to an unweighted mean when a count is unknown', () => {
    const d = mkData({ teams, measurements: [m], aggregates: [mkAgg('m', 'a', [4, 4, 4, 4, 4], 30), mkAgg('m', 'b', [2, 2, 2, 2, 2], null)] })
    const r = projectResult(d, m)
    expect(r.dims.awareness.weighted).toBe(false)
    expect(r.scores.awareness).toBe(3)
  })
  it('excludes missing scores instead of treating them as zero', () => {
    const a = mkAgg('m', 'b', [3, 3, 3, 3, 3], 20)
    a.scores.desire = null
    const d = mkData({ teams, measurements: [m], aggregates: [mkAgg('m', 'a', [5, 5, 5, 5, 5], 20), a] })
    expect(projectResult(d, m).scores.desire).toBe(5)
    expect(projectResult(d, m).overall).toBeCloseTo((4 + 5 + 4 + 4 + 4) / 5, 10)
  })
  it('suppresses small known groups but not unknown n, and excludes them from totals', () => {
    const d = mkData({ teams, measurements: [m], aggregates: [mkAgg('m', 'a', [4, 4, 4, 4, 4], 4), mkAgg('m', 'b', [2, 2, 2, 2, 2], null)] })
    expect(teamResult(d, m, 'a').dims.awareness).toMatchObject({ score: null, suppressed: true })
    expect(teamResult(d, m, 'b').dims.awareness).toMatchObject({ score: 2, suppressed: false })
    expect(projectResult(d, m).scores.awareness).toBe(2)
    expect(teamFindings(d, m).map((f) => f.team.id)).toEqual(['b'])
  })
})

describe('findings', () => {
  it('shows a team barrier even when the project average hides it and orders deterministically', () => {
    const teams = [mkTeam('a'), mkTeam('b'), mkTeam('c')]
    const m = mkMeasurement('m', ['a', 'b', 'c'])
    const d = mkData({ teams, measurements: [m], aggregates: [
      mkAgg('m', 'a', [4.5, 4.5, 2.9, 4.5, 4.5], 20), // knowledge barrier
      mkAgg('m', 'b', [4.5, 3.0, 4.5, 4.5, 4.5], 20), // desire barrier
      mkAgg('m', 'c', [4.5, 3.0, 4.5, 4.5, 4.5], 20), // same, tie â†’ by name
    ] })
    expect(projectResult(d, m).scores.desire).toBeGreaterThan(3)
    expect(teamFindings(d, m).map((f) => f.team.id)).toEqual(['b', 'c', 'a'])
  })
})

describe('versions and deltas', () => {
  it('only treats explicitly mapped versions as compatible', () => {
    const v1 = mkVersion('v1'); const v2 = mkVersion('v2', { version: 2 }); const v3 = mkVersion('v3', { version: 3, compatibleWith: ['v2'] })
    expect(versionsCompatible([v1, v2, v3], 'v1', 'v2')).toBe(false)
    expect(versionsCompatible([v1, v2, v3], 'v3', 'v2')).toBe(true)
    expect(versionsCompatible([v1, v2, v3], 'v2', 'v3')).toBe(true)
  })
  it('does not provide a baseline delta for incompatible versions', () => {
    const teams = [mkTeam('a')]
    const base = mkMeasurement('b', ['a'], { questionnaireVersionId: 'v1', date: '2026-01-01' })
    const cur = mkMeasurement('c', ['a'], { questionnaireVersionId: 'v2' })
    const d = mkData({ teams, versions: [mkVersion('v1'), mkVersion('v2', { version: 2 })], measurements: [base, cur], aggregates: [mkAgg('b', 'a', [3, 3, 3, 3, 3], 9), mkAgg('c', 'a', [2.5, 4, 4, 4, 4], 9)] })
    const f = teamFindings(d, cur, base)[0]
    expect(f.deltaComparable).toBe(false)
    expect(f.baselineScore).toBeNull()
  })
})

describe('adoption, participation and formatting', () => {
  it('returns N/A for zero or missing denominators and sums counts for ratios', () => {
    const m = mkMeasurement('m', ['a', 'b'])
    const obs = (id: string, team: string, n: number | null, den: number | null) => ({ id, projectId: 'p', metricId: 'x', measurementId: 'm', teamId: team, date: '', numerator: n, denominator: den, value: null, createdAt: '', updatedAt: '' })
    const d = mkData({ measurements: [m], metrics: [{ id: 'x', projectId: 'p', name: 'x', kind: 'ratio', unit: '', description: '', createdAt: '', updatedAt: '' }], observations: [obs('1', 'a', 5, 0), obs('2', 'b', 5, null)] })
    expect(adoption(d, m, 'x').value).toBeNull()
    d.observations.push(obs('3', 'a', 3, 10), obs('4', 'b', 1, 10))
    expect(adoption(d, m, 'x').value).toBeCloseTo(0.2, 10)
  })
  it('never invents participation counts', () => {
    const m = mkMeasurement('m', ['a', 'b'])
    const d = mkData({ teams: [mkTeam('a', 20), mkTeam('b', 20)], measurements: [m], aggregates: [mkAgg('m', 'a', [3, 3, 3, 3, 3], 10), mkAgg('m', 'b', [3, 3, 3, 3, 3], null)] })
    expect(participation(d, m)).toMatchObject({ responded: 10, eligible: 20, unknownTeams: 1, rate: 0.5 })
  })
  it('computes with unrounded values and explains display rounding', () => {
    expect(fmt(3.04)).toBe('3.0')
    expect(fmtDelta(4.04 - 3.96)).toBe('+0.1')
    expect(fmt(null)).toBe('N/A')
  })
  it('flags overdue only for open actions past due', () => {
    const a = { status: 'planned', dueDate: '2026-01-01' } as Action
    expect(isOverdue(a, '2026-01-02')).toBe(true)
    expect(isOverdue({ ...a, status: 'completed' }, '2026-01-02')).toBe(false)
    expect(isOverdue(a, '2026-01-01')).toBe(false)
  })
})
void mkProject

