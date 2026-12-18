import { Printer } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { adoption, completed, compatibleMeasurements, fmt, fmtDelta, isOverdue, participation, pct, projectResult, teamFindings, teamResult, versionOf } from '../domain/calc'
import { DIMENSIONS, DIMENSION_INFO, PROJECT_KINDS } from '../domain/types'
import { useData } from '../ui/app'
import { ACTION_STATUS } from '../domain/types'
import { ExportPanel } from '../ui/ExportPanel'
import { Button, Card, Empty, Field, PageHeader, Select, TableWrap, Tabs, td, th } from '../ui/kit'
import { ISO, dimLabel } from '../ui/shared'

const SECTIONS = [['scope', 'Scope and dates'], ['profile', 'ADKAR profile'], ['findings', 'Team findings'], ['history', 'Historical changes'], ['adoption', 'Adoption metrics'], ['actions', 'Actions']] as const
type Sec = (typeof SECTIONS)[number][0]

export function Reports() {
  const d = useData()
  const [tab, setTab] = useState<'report' | 'export'>('report')
  const ms = completed(d)
  const [mid, setMid] = useState('')
  const [sections, setSections] = useState<Sec[]>(SECTIONS.map((s) => s[0]))
  const m = ms.find((x) => x.id === mid) ?? ms[ms.length - 1]
  const base = m && ms.length > 1 && ms[0].id !== m.id ? ms[0] : null
  const comparable = !!(m && base && compatibleMeasurements(d, m, base))
  const has = (s: Sec) => sections.includes(s)
  const pr = m ? projectResult(d, m) : null
  const prb = base && comparable ? projectResult(d, base) : null
  const findings = m ? teamFindings(d, m, comparable ? base : null) : []
  const part = m ? participation(d, m) : null
  return (
    <div>
      <PageHeader title="Reports & exports" subtitle="Preview a printable report, or export your data in the format you need."
        actions={<><Link to="/settings?tab=data" className="text-sm font-medium text-accent hover:underline">Templates & import</Link>{tab === 'report' && <Button variant="primary" onClick={() => window.print()} disabled={!m}><Printer size={16} /> Print / save as PDF</Button>}</>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'report', label: 'Report' }, { id: 'export', label: 'Export data' }]} />
      <div className="pt-4">
        {tab === 'export' ? <ExportPanel /> : !m || !pr || !part ? <Empty title="No completed assessment">Complete an assessment to build a report.</Empty> : (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
            <Card className="no-print h-fit p-4"><Field label="Assessment"><Select value={m.id} onChange={(e) => setMid(e.target.value)}>{ms.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
              <fieldset className="mt-3"><legend className="mb-1 text-sm font-medium">Include</legend>{SECTIONS.map(([k, label]) => <label key={k} className="flex items-center gap-2 py-0.5 text-sm"><input type="checkbox" checked={has(k)} onChange={(e) => setSections(e.target.checked ? [...sections, k] : sections.filter((x) => x !== k))} />{label}</label>)}</fieldset></Card>
            <Card className="print-area space-y-6 p-6" aria-label="Report preview">
              <div><h2 className="text-2xl font-semibold">{d.project.name}: change report</h2><p className="text-sm text-sub">{m.name} · {ISO(m.date)}{d.project.isDemo ? ' · Fictional demonstration data' : ''}</p></div>
              {has('scope') && <section><h3 className="mb-1 font-semibold">Scope</h3><ul className="list-disc pl-5 text-sm"><li>Project type: {PROJECT_KINDS[d.project.kind]}. {d.project.goal}</li><li>Teams: {d.teams.filter((t) => m.teamIds.includes(t.id)).map((t) => t.name).join(', ')}</li><li>Project period: {ISO(d.project.startDate)} – {ISO(d.project.endDate)}</li><li>Questionnaire version {versionOf(d, m)?.version} · participation {pct(part.rate)} ({part.responded} of {part.eligible} known eligible)</li><li>Warning threshold ≤ {fmt(d.project.warningThreshold)}, target ≥ {fmt(d.project.targetThreshold)}, minimum group size {d.project.minGroupSize}</li></ul></section>}
              {has('profile') && <section><h3 className="mb-1 font-semibold">ADKAR profile</h3><TableWrap><table className="w-full"><thead><tr><th className={th}>Dimension</th><th className={th}>Score</th><th className={th}>{base?.name ?? 'Baseline'}</th><th className={th}>Change</th></tr></thead><tbody>{DIMENSIONS.map((x) => <tr key={x}><td className={td}>{DIMENSION_INFO[x].label}</td><td className={td}>{fmt(pr.scores[x])}</td><td className={td}>{fmt(prb?.scores[x])}</td><td className={td}>{pr.scores[x] != null && prb?.scores[x] != null ? fmtDelta(pr.scores[x]! - prb.scores[x]!) : 'N/A'}</td></tr>)}<tr className="font-medium"><td className={td}>Overall (descriptive)</td><td className={td}>{fmt(pr.overall)}</td><td className={td}>{fmt(prb?.overall)}</td><td className={td}>{pr.overall != null && prb?.overall != null ? fmtDelta(pr.overall - prb.overall) : 'N/A'}</td></tr></tbody></table></TableWrap></section>}
              {has('findings') && <section><h3 className="mb-1 font-semibold">Team findings</h3>{findings.length ? <ul className="list-disc pl-5 text-sm">{findings.map((f) => <li key={f.team.id}><strong>{f.team.name}</strong>: possible barrier at {dimLabel(f.barrier.dimension)} ({fmt(f.barrier.score)}{f.deltaComparable && f.baselineScore != null ? `, ${fmtDelta(f.barrier.score - f.baselineScore)} vs ${base!.name}` : ''}){f.barrier.provisional ? ' · provisional' : ''}</li>)}</ul> : <p className="text-sm">No team is at or below the warning threshold.</p>}
                <TableWrap><table className="mt-2 w-full"><thead><tr><th className={th}>Team</th>{DIMENSIONS.map((x) => <th key={x} className={th}>{DIMENSION_INFO[x].label}</th>)}</tr></thead><tbody>{d.teams.filter((t) => m.teamIds.includes(t.id)).map((t) => { const r = teamResult(d, m, t.id); return <tr key={t.id}><td className={td}>{t.name}</td>{DIMENSIONS.map((x) => <td key={x} className={td}>{r.dims[x].suppressed ? 'Hidden (small group)' : fmt(r.dims[x].score)}</td>)}</tr> })}</tbody></table></TableWrap></section>}
              {has('history') && <section><h3 className="mb-1 font-semibold">Historical changes</h3><TableWrap><table className="w-full"><thead><tr><th className={th}>Assessment</th><th className={th}>Date</th><th className={th}>Overall</th><th className={th}>Questionnaire</th></tr></thead><tbody>{ms.map((x) => { const r = projectResult(d, x); return <tr key={x.id}><td className={td}>{x.name}</td><td className={td}>{ISO(x.date)}</td><td className={td}>{fmt(r.overall)}</td><td className={td}>v{versionOf(d, x)?.version}</td></tr> })}</tbody></table></TableWrap></section>}
              {has('adoption') && <section><h3 className="mb-1 font-semibold">Actual adoption (observed, separate from survey)</h3>{d.metrics.length ? <ul className="list-disc pl-5 text-sm">{d.metrics.map((met) => { const a = adoption(d, m, met.id); return <li key={met.id}>{met.name}: {met.kind === 'ratio' ? (a.value == null ? 'N/A' : `${pct(a.value)} (${a.numerator} of ${a.denominator})`) : a.value == null ? 'N/A' : `${a.value} ${met.unit}`}</li> })}</ul> : <p className="text-sm">No metrics defined.</p>}</section>}
              {has('actions') && <section><h3 className="mb-1 font-semibold">Actions</h3>{d.actions.length ? <TableWrap><table className="w-full"><thead><tr><th className={th}>Action</th><th className={th}>Team</th><th className={th}>Due</th><th className={th}>Status</th></tr></thead><tbody>{d.actions.map((a) => <tr key={a.id}><td className={td}>{a.title}</td><td className={td}>{d.teams.find((t) => t.id === a.teamId)?.name ?? 'All'}</td><td className={td}>{ISO(a.dueDate)}</td><td className={td}>{ACTION_STATUS[a.status]}{isOverdue(a) ? ' (overdue)' : ''}</td></tr>)}</tbody></table></TableWrap> : <p className="text-sm">No actions.</p>}</section>}
              <p className="border-t border-line pt-3 text-xs text-sub">Scores are self-reported on a 1–5 scale and use the ADKAR model (Prosci) as an illustration, not as an official or validated tool. They show where to look, not why, and a change after an action does not prove the action caused it. Groups smaller than {d.project.minGroupSize} respondents are hidden.</p>
            </Card>
          </div>)}
      </div>
    </div>
  )
}
