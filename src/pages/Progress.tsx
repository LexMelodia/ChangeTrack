import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { db } from '../db/db'
import { ACTION_STATUS, newId, nowIso, DIMENSIONS, DIMENSION_INFO, type Dimension } from '../domain/types'
import { adoption, completed, compatibleMeasurements, distribution, fmt, fmtDelta, pct, projectResult, teamFindings, teamResult, versionOf } from '../domain/calc'
import { useData } from '../ui/app'
import { Badge, Button, Card, Dialog, Empty, Field, Input, PageHeader, Select, SidePanel, TableWrap, td, th, useFeedback } from '../ui/kit'
import { HowToRead } from '../ui/HowToRead'
import { BandBadge, DeltaText, ISO, band, dimLabel, plural } from '../ui/shared'

const COLORS: Record<string, string> = { overall: '#5e6ad2', awareness: '#0e9f9f', desire: '#d9822b', knowledge: '#8a63d2', ability: '#2c8fd6', reinforcement: '#5a9a3c' }

export function Progress() {
  const d = useData()
  const nav = useNavigate()
  const loc = useLocation()
  const { toast } = useFeedback()
  const [params, setParams] = useSearchParams()
  const [saving, setSaving] = useState(false)
  const [viewName, setViewName] = useState('')
  const teamsRef = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const close = (e: MouseEvent | KeyboardEvent) => {
      const el = teamsRef.current
      if (!el?.open) return
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !el.contains(e.target as Node)) el.open = false
    }
    document.addEventListener('mousedown', close); document.addEventListener('keydown', close)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close) }
  }, [])
  const ms = completed(d)
  const sel = ms.find((m) => m.id === params.get('m')) ?? ms[ms.length - 1]
  const bParam = params.get('b')
  const base = bParam === 'none' ? null : ms.find((m) => m.id === bParam) ?? (ms[0] && ms[0].id !== sel?.id ? ms[0] : null)
  const teamFilter = params.get('team') ? params.get('team')!.split(',') : []
  const dimFilter = (params.get('dim') as Dimension | null) || null
  const cell = params.get('cell')
  const set = (k: string, v: string | null) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); setParams(n, { replace: true }) }

  if (!sel) return <><PageHeader title="Progress" actions={<HowToRead />} /><Empty title="No completed assessments yet">Complete an assessment to see trends, team results and evidence.</Empty></>
  const teams = d.teams.filter((t) => sel.teamIds.includes(t.id) && (!teamFilter.length || teamFilter.includes(t.id)))
  const dims = dimFilter ? [dimFilter] : [...DIMENSIONS]
  const comparable = !!base && compatibleMeasurements(d, sel, base)
  const pr = projectResult(d, sel, teamFilter.length ? teamFilter : undefined)
  const prBase = base && comparable ? projectResult(d, base, teamFilter.length ? teamFilter : undefined) : null
  const findings = teamFindings(d, sel, comparable ? base : null)
  const filtered = Boolean(teamFilter.length || dimFilter || bParam || params.get('m'))

  // Trend data: only measurements whose questionnaire is comparable with the selected one are plotted.
  const trend = ms.map((m) => {
    const ok = compatibleMeasurements(d, m, sel)
    const r = ok ? projectResult(d, m, teamFilter.length ? teamFilter : undefined) : null
    return { name: m.name, overall: r?.overall ?? null, ...Object.fromEntries(DIMENSIONS.map((x) => [x, r?.scores[x] ?? null])) }
  })
  const hidden = ms.filter((m) => !compatibleMeasurements(d, m, sel)).length

  // Deterministic interpretation (no causal claims).
  const lines: string[] = []
  if (pr.overall != null) lines.push(prBase && prBase.overall != null ? `The overall score is ${fmt(pr.overall)} in ${sel.name}, a change of ${fmtDelta(pr.overall - prBase.overall)} points from ${base!.name}.` : `The overall score is ${fmt(pr.overall)} in ${sel.name}.`)
  if (prBase) {
    const ch = DIMENSIONS.filter((x) => pr.scores[x] != null && prBase.scores[x] != null).map((x) => ({ x, c: pr.scores[x]! - prBase.scores[x]! })).sort((a, b) => b.c - a.c)
    if (ch.length) lines.push(`The largest increase is in ${DIMENSION_INFO[ch[0].x].label} (${fmtDelta(ch[0].c)}); the smallest change is in ${DIMENSION_INFO[ch[ch.length - 1].x].label} (${fmtDelta(ch[ch.length - 1].c)}).`)
  } else if (base) lines.push('Changes cannot be shown because the two assessments use questionnaire versions that are not comparable.')
  const visibleFindings = findings.filter((f) => !teamFilter.length || teamFilter.includes(f.team.id))
  lines.push(visibleFindings.length ? `${plural(visibleFindings.length, 'team')} ${visibleFindings.length === 1 ? 'has' : 'have'} a dimension at or below ${fmt(d.project.warningThreshold)}: ${visibleFindings.map((f) => `${f.team.name} (${dimLabel(f.barrier.dimension)} ${fmt(f.barrier.score)})`).join(', ')}. Team results can differ from the overall average.` : `No team in view is at or below ${fmt(d.project.warningThreshold)}.`)

  const [cTeam, cDim] = (cell ?? '').split(':') as [string, Dimension]
  const panel = cell ? { teamId: cTeam, dim: cDim } : null

  const saveView = async () => { await db.views.put({ id: newId('view'), name: viewName.trim(), path: loc.pathname + loc.search, createdAt: nowIso() }); toast('View saved. Find it in the command palette or Settings → Workspace.'); setSaving(false); setViewName('') }

  return (
    <div className="space-y-6">
      <PageHeader title="Progress" subtitle="See how scores moved, where teams differ, and what evidence sits behind each result."
        actions={<><HowToRead /><Button onClick={() => setSaving(true)}>Save this view</Button></>} />
      <Card className="no-print p-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Assessment"><Select value={sel.id} onChange={(e) => set('m', e.target.value)}>{ms.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
          <Field label="Compare with"><Select value={base?.id ?? 'none'} onChange={(e) => set('b', e.target.value)}><option value="none">No comparison</option>{ms.filter((m) => m.id !== sel.id).map((m) => <option key={m.id} value={m.id}>{m.name}{m.id === ms[0].id && !/baseline/i.test(m.name) ? ' (baseline)' : ''}</option>)}</Select></Field>
          <Field label="Dimension"><Select value={dimFilter ?? ''} onChange={(e) => set('dim', e.target.value)}><option value="">All dimensions</option>{DIMENSIONS.map((x) => <option key={x} value={x}>{DIMENSION_INFO[x].label}</option>)}</Select></Field>
          <div><span className="mb-1 block text-sm font-medium">Teams</span><details ref={teamsRef} className="relative"><summary className="flex h-9 cursor-pointer items-center rounded-md border border-line bg-surface px-2.5 text-sm">{teamFilter.length ? `${teamFilter.length} selected` : 'All teams'}</summary>
            <div className="absolute z-10 mt-1 w-56 rounded-md border border-line bg-surface p-2 shadow-lg">{d.teams.filter((t) => sel.teamIds.includes(t.id)).map((t) => <label key={t.id} className="flex items-center gap-2 py-1 text-sm"><input type="checkbox" checked={!teamFilter.length || teamFilter.includes(t.id)} onChange={(e) => { const all = d.teams.filter((x) => sel.teamIds.includes(x.id)).map((x) => x.id); const cur = teamFilter.length ? teamFilter : all; const next = e.target.checked ? [...cur, t.id] : cur.filter((x) => x !== t.id); set('team', next.length === all.length || !next.length ? null : next.join(',')) }} />{t.name}</label>)}</div></details></div>
        </div>
        <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-sub">Showing: {sel.name} · {teamFilter.length ? plural(teamFilter.length, 'team') : 'all teams'} · {dimFilter ? DIMENSION_INFO[dimFilter].label : 'all dimensions'}{filtered && <Button small variant="ghost" onClick={() => setParams({}, { replace: true })}>Reset filters</Button>}</p>
      </Card>

      {base && !comparable && <p role="alert" className="rounded-md bg-warn-soft px-3 py-2 text-sm text-warn">“{sel.name}” and “{base.name}” use questionnaire versions that are not comparable, so deltas are turned off. Choose another comparison or publish a version that keeps the same questions.</p>}

      <Card className="p-4"><h2 className="mb-2 text-lg font-semibold">What this shows</h2><ul className="list-disc space-y-1 pl-5 text-sm">{lines.map((l, i) => <li key={i}>{l}</li>)}</ul></Card>

      <Card className="p-4">
        <h2 className="mb-2 text-lg font-semibold">Trend</h2>
        <div className="h-72" role="img" aria-label="Line chart of overall and per-dimension scores across completed assessments">
          <ResponsiveContainer width="100%" height="100%"><LineChart data={trend} margin={{ left: -10, right: 56, top: 8 }}>
            <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" /><XAxis dataKey="name" tick={{ fontSize: 12, fill: 'var(--sub)' }} /><YAxis domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} tick={{ fontSize: 12, fill: 'var(--sub)' }} />
            <Tooltip formatter={(v) => (typeof v === 'number' ? v.toFixed(1) : 'N/A')} contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', fontSize: 13 }} /><Legend wrapperStyle={{ fontSize: 12 }} itemSorter={(i) => (i.dataKey === 'overall' ? -1 : DIMENSIONS.indexOf(i.dataKey as Dimension))} />
            <ReferenceLine y={d.project.warningThreshold} stroke="var(--bad)" strokeDasharray="4 4" label={{ value: 'warning', fontSize: 11, fill: 'var(--bad)', position: 'right' }} />
            <ReferenceLine y={d.project.targetThreshold} stroke="var(--good)" strokeDasharray="4 4" label={{ value: 'target', fontSize: 11, fill: 'var(--good)', position: 'right' }} />
            {dims.map((x) => <Line key={x} type="monotone" dataKey={x} name={DIMENSION_INFO[x].label} stroke={COLORS[x]} strokeWidth={dimFilter ? 3 : 1.5} strokeOpacity={dimFilter ? 1 : 0.65} dot={{ r: dimFilter ? 3 : 2 }} connectNulls={false} isAnimationActive={false} />)}
            {!dimFilter && <Line type="monotone" dataKey="overall" name="Overall" stroke={COLORS.overall} strokeWidth={4} dot={{ r: 4 }} connectNulls={false} isAnimationActive={false} />}
          </LineChart></ResponsiveContainer></div>
        {hidden > 0 && <p className="mt-1 text-xs text-warn">{plural(hidden, 'assessment')} {hidden === 1 ? 'uses a questionnaire version that is' : 'use a questionnaire version that is'} not comparable with “{sel.name}” and {hidden === 1 ? 'is' : 'are'} not plotted.</p>}
      </Card>

      <section aria-label="Team results by dimension">
        <h2 className="mb-1 text-lg font-semibold">Team results</h2>
        <p className="mb-2 text-sm text-sub">Scale 1–5. Select a cell to see the evidence behind it. Symbols: ▼ at or below {fmt(d.project.warningThreshold)}, ✓ at or above {fmt(d.project.targetThreshold)}.</p>
        <TableWrap><table className="w-full"><thead><tr><th className={th}>Team</th>{dims.map((x) => <th key={x} className={th}>{DIMENSION_INFO[x].label}</th>)}<th className={th}>Respondents</th></tr></thead>
          <tbody>{teams.map((t) => { const r = teamResult(d, sel, t.id); const rb = base && comparable ? teamResult(d, base, t.id) : null
            return <tr key={t.id}><th scope="row" className={`${td} text-left font-medium`}>{t.name}</th>{dims.map((x) => {
              const c = r.dims[x]; const b = band(c.score, d.project)
              const delta = c.score != null && rb?.dims[x].score != null ? c.score - rb.dims[x].score! : null
              return <td key={x} className={td}><button onClick={() => set('cell', `${t.id}:${x}`)} aria-label={`${t.name} ${DIMENSION_INFO[x].label}: ${c.suppressed ? 'hidden, small group' : fmt(c.score)}. Open evidence`}
                className={`w-full min-w-24 rounded-md px-2 py-1.5 text-left hover:ring-2 hover:ring-accent ${b === 'low' ? 'bg-bad-soft text-bad' : b === 'high' ? 'bg-good-soft text-good' : b === 'mid' ? 'bg-warn-soft text-warn' : 'bg-muted text-sub'}`}>
                {c.suppressed ? <span className="text-xs">Hidden (n&lt;{d.project.minGroupSize})</span> : c.score == null ? <span className="text-xs">No data</span> : <><span className="font-semibold">{b === 'low' ? '▼ ' : b === 'high' ? '✓ ' : ''}{fmt(c.score)}</span>{delta != null && <span className="ml-1 text-xs">{fmtDelta(delta)}</span>}</>}</button></td> })}
              <td className={td}>{r.respondents ?? 'unknown'}</td></tr> })}
            <tr className="bg-muted"><th scope="row" className={`${td} text-left font-semibold`}>All teams</th>{dims.map((x) => <td key={x} className={`${td} font-semibold`}>{fmt(pr.scores[x])}{prBase?.scores[x] != null && pr.scores[x] != null && <span className="ml-1 text-xs font-normal text-sub">{fmtDelta(pr.scores[x]! - prBase.scores[x]!)}</span>}</td>)}<td className={td} /></tr></tbody></table></TableWrap>
        <p className="mt-1 text-xs text-sub">“All teams” is weighted by respondent counts when every count is known, otherwise an unweighted team average; hidden small groups are excluded.</p>
      </section>

      <AdoptionSection />
      <Timeline />

      <details className="rounded-lg border border-line bg-surface p-4"><summary className="cursor-pointer font-semibold">Detailed comparison table</summary>
        <div className="mt-3"><TableWrap><table className="w-full"><thead><tr><th className={th}>Team</th><th className={th}>Dimension</th><th className={th}>{base?.name ?? 'Comparison'}</th><th className={th}>{sel.name}</th><th className={th}>Change (points)</th></tr></thead>
          <tbody>{teams.flatMap((t) => dims.map((x) => { const a = base && comparable ? teamResult(d, base, t.id).dims[x].score : null; const b = teamResult(d, sel, t.id).dims[x].score
            return <tr key={t.id + x}><td className={td}>{t.name}</td><td className={td}>{DIMENSION_INFO[x].label}</td><td className={td}>{fmt(a)}</td><td className={td}>{fmt(b)}</td><td className={td}>{a != null && b != null ? fmtDelta(b - a) : 'N/A'}</td></tr> }))}</tbody></table></TableWrap></div></details>

      <SidePanel open={!!panel} onClose={() => set('cell', null)} title={panel ? `${d.teams.find((t) => t.id === panel.teamId)?.name} · ${DIMENSION_INFO[panel.dim]?.label}` : ''}>
        {panel && <Evidence teamId={panel.teamId} dim={panel.dim} />}
      </SidePanel>
      <Dialog open={saving} onClose={() => setSaving(false)} title="Save this view" footer={<><Button onClick={() => setSaving(false)}>Cancel</Button><Button variant="primary" disabled={!viewName.trim()} onClick={saveView}>Save</Button></>}>
        <Field label="Name"><Input autoFocus value={viewName} onChange={(e) => setViewName(e.target.value)} placeholder="e.g. Legal vs baseline" /></Field></Dialog>
    </div>
  )

  function Evidence({ teamId, dim }: { teamId: string; dim: Dimension }) {
    const t = d.teams.find((x) => x.id === teamId)
    if (!t || !DIMENSIONS.includes(dim)) return <p className="text-sm text-sub">Nothing to show.</p>
    const r = teamResult(d, sel!, teamId)
    const c = r.dims[dim]
    const rb = base && comparable ? teamResult(d, base, teamId).dims[dim].score : null
    const dist = !c.suppressed ? distribution(d, sel!, teamId, dim) : null
    const comments = !c.suppressed ? d.responses.filter((x) => x.measurementId === sel!.id && x.teamId === teamId && x.comment.trim()).slice(0, 5) : []
    const related = d.actions.filter((a) => a.teamId === teamId && a.dimension === dim)
    return (
      <div className="space-y-4 text-sm">
        {c.suppressed ? <p className="rounded-md bg-muted px-3 py-2">This result is hidden because fewer than {d.project.minGroupSize} valid respondents ({c.n}) answered. Hiding reduces, but does not remove, the risk of identifying individuals.</p> : (
          <>
            <div><p className="text-3xl font-semibold">{fmt(c.score)}<span className="text-base font-normal text-sub"> (scale 1–5)</span></p><div className="mt-1 flex flex-wrap items-center gap-2"><BandBadge score={c.score} project={d.project} />{base && comparable && <span>vs {base.name}: <DeltaText delta={c.score != null && rb != null ? c.score - rb : null} /></span>}</div></div>
            <dl className="grid grid-cols-2 gap-2"><div><dt className="text-sub">Assessment</dt><dd>{sel!.name}</dd></div><div><dt className="text-sub">Valid respondents</dt><dd>{c.n ?? 'unknown'}{r.source === 'aggregate' ? ' (aggregate entry)' : ''}</dd></div><div><dt className="text-sub">Questionnaire</dt><dd>Version {versionOf(d, sel!)?.version}</dd></div><div><dt className="text-sub">Source</dt><dd>{r.source === 'individual' ? 'Individual responses' : 'Team scores'}</dd></div></dl>
            {c.n == null && <p className="text-sub">The number of respondents is unknown, so small-group protection could not be applied.</p>}
            <p className="text-sub">{DIMENSION_INFO[dim].definition}</p>
            {dist ? <div><h3 className="mb-1 font-semibold">Answer distribution</h3><div className="h-40" role="img" aria-label="Bar chart of how many answers were given for each score from 1 to 5"><ResponsiveContainer width="100%" height="100%"><BarChart data={dist.map((n, i) => ({ score: String(i + 1), answers: n }))} margin={{ left: -20 }}><XAxis dataKey="score" tick={{ fontSize: 12, fill: 'var(--sub)' }} /><YAxis allowDecimals={false} tick={{ fontSize: 12, fill: 'var(--sub)' }} /><Tooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)' }} /><Bar isAnimationActive={false} dataKey="answers" fill="#5e6ad2" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer></div><p className="text-xs text-sub">Number of item answers per score (N/A excluded).</p></div> : r.source === 'aggregate' ? <p className="text-sub">No distribution: this result was entered as a team score, not individual responses.</p> : null}
            {comments.length > 0 && <div><h3 className="mb-1 font-semibold">Recorded comments{d.project.isDemo ? ' (fictional)' : ''}</h3><ul className="list-disc space-y-1 pl-5">{comments.map((x) => <li key={x.id}>{x.comment}</li>)}</ul></div>}
          </>)}
        <div><h3 className="mb-1 font-semibold">Related actions</h3>{related.length ? <ul className="space-y-1">{related.map((a) => <li key={a.id}>{a.title} <Badge>{ACTION_STATUS[a.status]}</Badge></li>)}</ul> : <p className="text-sub">No actions yet for this team and dimension.</p>}</div>
        <Button variant="primary" onClick={() => nav(`/actions?new=1&team=${teamId}&dim=${dim}`)}>Plan an action</Button>
      </div>
    )
  }

  function AdoptionSection() {
    const ratio = d.metrics.filter((x) => x.kind === 'ratio')
    const value = d.metrics.filter((x) => x.kind === 'value')
    if (!d.metrics.length) return null
    return (
      <section aria-label="Actual adoption"><h2 className="mb-1 text-lg font-semibold">Actual adoption</h2><p className="mb-2 text-sm text-sub">Observed usage numbers entered manually. Shown separately from survey scores: adoption is not the same as readiness.</p>
        <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">{ratio.map((met) => (
          <Card key={met.id} className="p-4"><h3 className="font-semibold">{met.name}</h3>
            <TableWrap><table className="mt-2 w-full"><thead><tr><th className={th}>Team</th>{ms.map((m) => <th key={m.id} className={th}>{m.name}</th>)}</tr></thead>
              <tbody>{[{ id: undefined as string | undefined, name: 'All teams' }, ...teams.map((t) => ({ id: t.id as string | undefined, name: t.name }))].map((t) => <tr key={t.id ?? 'all'}><td className={td}>{t.name}</td>{ms.map((m) => { const a = adoption(d, m, met.id, t.id); return <td key={m.id} className={`${td} whitespace-nowrap`}>{a.value == null ? 'N/A' : `${pct(a.value)} (${a.numerator}/${a.denominator})`}</td> })}</tr>)}</tbody></table></TableWrap></Card>))}
          {value.map((met) => <Card key={met.id} className="p-4"><h3 className="font-semibold">{met.name}</h3><ul className="mt-2 text-sm">{ms.map((m) => { const a = adoption(d, m, met.id); return <li key={m.id} className="flex justify-between border-t border-line py-1"><span>{m.name}</span><span>{a.value == null ? 'N/A' : `${a.value} ${met.unit}`}</span></li> })}</ul></Card>)}</div></section>
    )
  }

  function Timeline() {
    const teamSuffix = (title: string, teamId: string | null) => {
      const name = d.teams.find((t) => t.id === teamId)?.name
      return name && !title.toLowerCase().includes(name.toLowerCase()) ? ` (${name})` : ''
    }
    const ev = [...ms.map((m) => ({ date: m.date, label: `Assessment: ${m.name}`, kind: 'm' as const })),
      ...d.actions.filter((a) => a.status !== 'cancelled').map((a) => ({ date: a.completedAt ?? a.dueDate, label: `${a.status === 'completed' ? 'Action completed' : 'Action due'}: ${a.title}${teamSuffix(a.title, a.teamId)}`, kind: 'a' as const }))].filter((e) => e.date).sort((a, b) => a.date.localeCompare(b.date))
    return (
      <section aria-label="Intervention timeline"><h2 className="mb-1 text-lg font-semibold">Interventions and assessments</h2>
        <Card className="p-4"><ol className="space-y-1.5 border-l border-line pl-4 text-sm">{ev.map((e, i) => <li key={i} className="relative"><span className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full ${e.kind === 'm' ? 'bg-accent' : 'bg-sub'}`} /><span className="mr-2 text-xs text-sub">{ISO(e.date)}</span>{e.label}</li>)}</ol></Card></section>
    )
  }
}
