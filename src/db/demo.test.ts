import { beforeEach, describe, expect, it } from 'vitest'
import { ChangeTrackDB, loadProjectData } from './db'
import { DEMO_PROJECT_ID, ensureSeeded, resetDemo } from './demo'
import { completed, participation, projectResult, teamFindings } from '../domain/calc'

let db: ChangeTrackDB
beforeEach(async () => { db = new ChangeTrackDB('t' + Math.random()); await ensureSeeded(db) })

describe('demo data', () => {
  it('derives the Legal desire finding from records', async () => {
    const d = (await loadProjectData(DEMO_PROJECT_ID, db))!
    const ms = completed(d)
    expect(ms).toHaveLength(3)
    const latest = ms[2]
    const f = teamFindings(d, latest, ms[0])
    expect(f[0].team.name).toBe('Legal')
    expect(f[0].barrier.dimension).toBe('desire')
    expect(f[0].barrier.score).toBeLessThanOrEqual(3)
    expect(f.map((x) => x.team.name)).toContain('Tax')
    expect(f[1].barrier.dimension).toBe('knowledge')
    const legalAwareness = projectResult(d, latest, [f[0].team.id])
    expect(legalAwareness.scores.awareness).toBeGreaterThan(3)
    expect(projectResult(d, latest).overall!).toBeGreaterThan(projectResult(d, ms[0]).overall!)
    expect(d.teams.reduce((s, t) => s + (t.eligible ?? 0), 0)).toBe(150)
    expect(participation(d, latest).rate).toBeGreaterThan(0.7)
  })
  it('seeds once and reset replaces only demo projects', async () => {
    expect(await ensureSeeded(db)).toBe(false)
    await db.projects.put({ ...(await db.projects.get(DEMO_PROJECT_ID))!, id: 'mine', name: 'Mine', isDemo: false })
    await resetDemo(db)
    expect(await db.projects.get('mine')).toBeTruthy()
    expect(await db.projects.count()).toBe(4)
  })
})
