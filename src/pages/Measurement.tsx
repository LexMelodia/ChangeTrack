import { useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { db } from '../db/db'
import { addResponse, deleteAggregate, deleteResponse, saveAggregate, saveObservation, updateMeasurement } from '../db/ops'
import { fmt, projectResult, teamResult, versionOf } from '../domain/calc'
import { DIMENSIONS, DIMENSION_INFO, type Dimension } from '../domain/types'
import { useData } from '../ui/app'
import { Badge, Button, Card, Dialog, Field, Input, PageHeader, Select, TableWrap, Tabs, Textarea, td, th, useFeedback } from '../ui/kit'
import { ISO } from '../ui/shared'

type Mode = 'responses' | 'scores' | 'adoption' | 'results'

export function MeasurementPage() {
  const d = useData()
  const { mid } = useParams()
  const m = d.measurements.find((x) => x.id === mid)
  const [params, setParams] = useSearchParams()
  const nav = useNavigate()
  const { confirm, toast } = useFeedback()
  const [edit, setEdit] = useState(false)
  if (!m) return <Navigate to="/assessments" replace />
  const mode = (params.get('mode') as Mode) || 'responses'
  const v = versionOf(d, m)!
  const completedM = m.status === 'completed'
  const guardEdit = async () => !completedM || (await confirm({ title: 'Edit a completed measurement?', confirmLabel: 'Edit anyway', body: <p>“{m.name}” is marked as completed and may already be used in findings and reports. Changes will update those results.</p> }))

  return (
    <div className="space-y-4">
      <p className="text-sm"><Link className="text-accent hover:underline" to="/assessments">← Assessments</Link></p>
      <PageHeader title={m.name} subtitle={<>{ISO(m.date)} · questionnaire version {v.version} · {m.teamIds.length} teams · {completedM ? <Badge tone="good">Completed</Badge> : <Badge tone="warn">Draft</Badge>}</>}
        actions={<><Button onClick={async () => { if (await guardEdit()) setEdit(true) }}>Edit details</Button>
          {completedM ? <Button onClick={async () => { await updateMeasurement(m.id, { status: 'draft' }); toast('Reopened as draft.') }}>Reopen</Button>
            : <Button variant="primary" onClick={async () => { await updateMeasurement(m.id, { status: 'completed' }); toast('Marked as completed. Findings now use this measurement.'); nav('/') }}>Mark as completed</Button>}</>} />
      <Tabs<Mode> value={mode} onChange={(t) => setParams({ mode: t })} tabs={[{ id: 'responses', label: 'Questionnaire responses' }, { id: 'scores', label: 'Team scores' }, { id: 'adoption', label: 'Adoption metrics' }, { id: 'results', label: 'Results so far' }]} />
      {mode === 'responses' && <Responses guard={guardEdit} />}
      {mode === 'scores' && <Scores guard={guardEdit} />}
      {mode === 'adoption' && <Adoption guard={guardEdit} />}
      {mode === 'results' && <Results />}
      <EditDialog open={edit} onClose={() => setEdit(false)} />
    </div>
  )

  function EditDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
    const [name, setName] = useState(m!.name)
    const [date, setDate] = useState(m!.date)
    const [teamIds, setTeamIds] = useState(m!.teamIds)
    return <Dialog open={open} onClose={onClose} title="Measurement details" footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!name.trim() || !teamIds.length} onClick={async () => { await updateMeasurement(m!.id, { name: name.trim(), date, teamIds }); toast('Details saved.'); onClose() }}>Save</Button></>}>
      <div className="space-y-3"><Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field><Field label="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <fieldset><legend className="mb-1 text-sm font-medium">Teams</legend>{d.teams.filter((t) => !t.archived || teamIds.includes(t.id)).map((t) => <label key={t.id} className="mr-4 inline-flex items-center gap-1.5 text-sm"><input type="checkbox" checked={teamIds.includes(t.id)} onChange={(e) => setTeamIds(e.target.checked ? [...teamIds, t.id] : teamIds.filter((x) => x !== t.id))} />{t.name}</label>)}</fieldset>
        <p className="text-xs text-sub">The questionnaire version ({v.version}) cannot change once responses exist.</p></div></Dialog>
  }

  function Responses({ guard }: { guard: () => Promise<boolean> }) {
    const teams = d.teams.filter((t) => m!.teamIds.includes(t.id))
    const mine = d.responses.filter((r) => r.measurementId === m!.id)
    const [team, setTeam] = useState(teams[0]?.id ?? '')
    const nextAlias = useMemo(() => `R${String(mine.filter((r) => r.teamId === team).length + 1).padStart(3, '0')}`, [mine, team])
    const [alias, setAlias] = useState('')
    const [answers, setAnswers] = useState<Record<string, number | null>>({})
    const [comment, setComment] = useState('')
    const [err, setErr] = useState('')
    const hasAgg = d.aggregates.some((a) => a.measurementId === m!.id && a.teamId === team)
    const save = async () => {
      setErr('')
      if (!(await guard())) return
      try {
        await addResponse({ projectId: d.project.id, measurementId: m!.id, teamId: team, respondent: (alias || nextAlias).trim(), answers: Object.fromEntries(v.questions.map((q) => [q.id, answers[q.id] ?? null])), comment: comment.trim() })
        setAnswers({}); setComment(''); setAlias(''); toast('Response saved.')
      } catch (e) { setErr((e as Error).message) }
    }
    return (
      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card className="p-4">
          <h2 className="mb-1 text-lg font-semibold">Add a response</h2>
          <p className="mb-3 text-sm text-sub">Use a pseudonymous alias (not a name or e-mail). Leave a question unanswered or choose N/A if it does not apply.</p>
          <div className="mb-4 grid max-w-xl gap-3 sm:grid-cols-2">
            <Field label="Team"><Select value={team} onChange={(e) => setTeam(e.target.value)}>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
            <Field label="Respondent alias"><Input value={alias} placeholder={nextAlias} onChange={(e) => setAlias(e.target.value)} /></Field>
          </div>
          {hasAgg && <p role="alert" className="mb-3 rounded-md bg-warn-soft px-3 py-2 text-sm text-warn">This team already has aggregate scores for this measurement. Remove them under “Team scores” before adding individual responses.</p>}
          <ol className="space-y-4">{v.questions.map((q, i) => (
            <li key={q.id}><fieldset><legend className="mb-1.5 text-sm"><span className="text-sub">{DIMENSION_INFO[q.dimension].label} · </span>{i + 1}. {q.text}</legend>
              <div className="flex flex-wrap gap-1.5">{[1, 2, 3, 4, 5].map((n) => (
                <label key={n} className={`flex h-9 min-w-[2.25rem] cursor-pointer items-center justify-center rounded-md border px-2 text-sm ${answers[q.id] === n ? 'border-accent bg-accent text-accent-fg' : 'border-line hover:bg-muted'}`}>
                  <input type="radio" className="sr-only" name={q.id} checked={answers[q.id] === n} onChange={() => setAnswers({ ...answers, [q.id]: n })} aria-label={`${n} – ${v.anchors[n - 1]}`} />{n}</label>))}
                <label className={`flex h-9 cursor-pointer items-center rounded-md border px-2.5 text-sm ${answers[q.id] === null && q.id in answers ? 'border-accent bg-accent text-accent-fg' : 'border-line hover:bg-muted'}`}>
                  <input type="radio" className="sr-only" name={q.id} checked={answers[q.id] === null && q.id in answers} onChange={() => setAnswers({ ...answers, [q.id]: null })} />N/A</label></div>
              <p className="mt-1 flex justify-between text-xs text-sub"><span>1 = {v.anchors[0]}</span><span>5 = {v.anchors[4]}</span></p></fieldset></li>))}</ol>
          <Field label="Comment (optional)" className="mt-4"><Textarea value={comment} onChange={(e) => setComment(e.target.value)} /></Field>
          {err && <p role="alert" className="mt-2 text-sm text-bad">{err}</p>}
          <div className="mt-4"><Button variant="primary" disabled={!team || hasAgg} onClick={save}>Save response</Button></div>
        </Card>
        <Card className="p-4"><h2 className="mb-2 text-lg font-semibold">Responses ({mine.length})</h2>
          {mine.length === 0 ? <p className="text-sm text-sub">No individual responses yet.</p> : (
            <div className="max-h-[32rem] overflow-y-auto"><table className="w-full"><tbody>{mine.map((r) => (
              <tr key={r.id}><td className={td}>{d.teams.find((t) => t.id === r.teamId)?.name}</td><td className={td}>{r.respondent}</td><td className={td}>{Object.values(r.answers).filter((x) => x !== null).length}/{v.questions.length}</td>
                <td className={td}><Button small variant="ghost" aria-label={`Delete response ${r.respondent}`} onClick={async () => { if (await guard() && await confirm({ title: 'Delete this response?', danger: true, confirmLabel: 'Delete', body: <p>Response {r.respondent} will be removed.</p> })) await deleteResponse(r.id) }}>Delete</Button></td></tr>))}</tbody></table></div>)}
        </Card>
      </div>
    )
  }

  function Scores({ guard }: { guard: () => Promise<boolean> }) {
    const teams = d.teams.filter((t) => m!.teamIds.includes(t.id))
    return (
      <div className="space-y-3">
        <p className="text-sm text-sub">Enter summary scores (1–5, decimals allowed) per team. Leave blank if unknown; blank is never treated as zero. “Valid respondents” is optional; without it small-group protection cannot be applied.</p>
        <TableWrap><table className="w-full"><thead><tr><th className={th}>Team</th>{DIMENSIONS.map((x) => <th key={x} className={th}>{DIMENSION_INFO[x].label}</th>)}<th className={th}>Valid respondents</th><th className={th} /></tr></thead>
          <tbody>{teams.map((t) => <ScoreRow key={t.id} teamId={t.id} name={t.name} guard={guard} />)}</tbody></table></TableWrap>
      </div>
    )
  }
  function ScoreRow({ teamId, name, guard }: { teamId: string; name: string; guard: () => Promise<boolean> }) {
    const agg = d.aggregates.find((a) => a.measurementId === m!.id && a.teamId === teamId)
    const indiv = d.responses.filter((r) => r.measurementId === m!.id && r.teamId === teamId).length
    const [vals, setVals] = useState<Record<Dimension, string>>(Object.fromEntries(DIMENSIONS.map((x) => [x, agg?.scores[x] != null ? String(agg.scores[x]) : ''])) as Record<Dimension, string>)
    const [n, setN] = useState(agg?.counts.awareness != null ? String(agg.counts.awareness) : '')
    const [err, setErr] = useState('')
    const elig = d.teams.find((t) => t.id === teamId)?.eligible
    const save = async (replace = false) => {
      setErr('')
      const scores = {} as Record<Dimension, number | null>
      for (const x of DIMENSIONS) {
        if (vals[x].trim() === '') { scores[x] = null; continue }
        const num = Number(vals[x].replace(',', '.'))
        if (!Number.isFinite(num) || num < 1 || num > 5) return setErr(`${DIMENSION_INFO[x].label} must be between 1 and 5.`)
        scores[x] = num
      }
      if (!Object.values(scores).some((x) => x !== null)) return setErr('Enter at least one score.')
      const count = n.trim() === '' ? null : Number(n)
      if (count !== null && (!Number.isInteger(count) || count < 0 || (elig != null && count > elig))) return setErr(`Respondents must be a whole number${elig != null ? ` up to ${elig}` : ''}.`)
      if (!(await guard())) return
      try { await saveAggregate({ projectId: d.project.id, measurementId: m!.id, teamId, scores, respondents: count, replaceIndividual: replace }); toast(`Saved scores for ${name}.`) } catch (e) { setErr((e as Error).message) }
    }
    if (indiv > 0) return <tr><td className={td}>{name}</td><td className={td} colSpan={6}><span className="text-sm text-sub">{indiv} individual responses exist for this team. </span>
      <Button small onClick={async () => { if (await confirm({ title: `Replace individual responses for ${name}?`, danger: true, confirmLabel: 'Replace with aggregate', body: <p>This deletes {indiv} individual responses for this measurement so team-level scores do not overlap. Consider downloading a backup first.</p> })) { setVals(Object.fromEntries(DIMENSIONS.map((x) => [x, ''])) as Record<Dimension, string>); await deleteIndividuals(teamId) } }}>Switch to aggregate scores…</Button></td></tr>
    return (
      <tr><td className={td}>{name}{err && <p role="alert" className="text-xs text-bad">{err}</p>}</td>
        {DIMENSIONS.map((x) => <td key={x} className={td}><Input aria-label={`${name} ${DIMENSION_INFO[x].label}`} className="w-20" inputMode="decimal" value={vals[x]} onChange={(e) => setVals({ ...vals, [x]: e.target.value })} /></td>)}
        <td className={td}><Input aria-label={`${name} valid respondents`} className="w-24" inputMode="numeric" value={n} onChange={(e) => setN(e.target.value)} /></td>
        <td className={`${td} whitespace-nowrap`}><Button small variant="primary" onClick={() => save()}>Save</Button>{agg && <Button small variant="ghost" onClick={async () => { if (await guard()) { await deleteAggregate(agg.id); toast('Scores removed.') } }}>Remove</Button>}</td></tr>
    )
  }
  async function deleteIndividuals(teamId: string) {
    await db.responses.where('measurementId').equals(m!.id).filter((r) => r.teamId === teamId).delete()
  }

  function Adoption({ guard }: { guard: () => Promise<boolean> }) {
    const teams = d.teams.filter((t) => m!.teamIds.includes(t.id))
    if (!d.metrics.length) return <p className="text-sm text-sub">No adoption metrics are defined. Add one in Settings → Data & imports.</p>
    return (
      <div className="space-y-4"><p className="text-sm text-sub">Record what you actually observed (for example from usage reports). These numbers are shown separately from survey scores.</p>
        {d.metrics.map((met) => (
          <Card key={met.id} className="p-4"><h2 className="font-semibold">{met.name}</h2><p className="mb-2 text-sm text-sub">{met.description}</p>
            <TableWrap><table className="w-full"><thead><tr><th className={th}>Team</th>{met.kind === 'ratio' ? <><th className={th}>Numerator</th><th className={th}>Denominator</th><th className={th}>Result</th></> : <th className={th}>Value ({met.unit})</th>}<th className={th} /></tr></thead>
              <tbody>{[{ id: null as string | null, name: 'All teams (overall)' }, ...teams.map((t) => ({ id: t.id as string | null, name: t.name }))].map((t) => <ObsRow key={t.id ?? 'all'} metricId={met.id} kind={met.kind} teamId={t.id} label={t.name} guard={guard} />)}</tbody></table></TableWrap></Card>))}</div>
    )
  }
  function ObsRow({ metricId, kind, teamId, label, guard }: { metricId: string; kind: 'ratio' | 'value'; teamId: string | null; label: string; guard: () => Promise<boolean> }) {
    const o = d.observations.find((x) => x.metricId === metricId && x.measurementId === m!.id && x.teamId === teamId)
    const [a, setA] = useState(o?.numerator != null ? String(o.numerator) : '')
    const [b, setB] = useState(o?.denominator != null ? String(o.denominator) : '')
    const [val, setVal] = useState(o?.value != null ? String(o.value) : '')
    const [err, setErr] = useState('')
    const res = kind === 'ratio' ? (o && o.denominator && o.denominator > 0 && o.numerator != null ? `${Math.round((o.numerator / o.denominator) * 100)}%` : 'N/A') : ''
    const save = async () => {
      setErr('')
      const num = (s: string) => (s.trim() === '' ? null : Number(s))
      const [n1, n2, n3] = [num(a), num(b), num(val)]
      if (kind === 'ratio') {
        if ([n1, n2].some((x) => x !== null && (!Number.isInteger(x) || x < 0))) return setErr('Counts must be whole numbers, 0 or more.')
        if (n1 !== null && n2 !== null && n1 > n2) return setErr('Numerator cannot exceed the denominator.')
        if (n1 === null && n2 === null) return setErr('Enter a count.')
      } else if (n3 === null || !Number.isFinite(n3)) return setErr('Enter a number.')
      if (!(await guard())) return
      await saveObservation({ projectId: d.project.id, metricId, measurementId: m!.id, teamId, date: m!.date, numerator: kind === 'ratio' ? n1 : null, denominator: kind === 'ratio' ? n2 : null, value: kind === 'value' ? n3 : null })
      toast('Observation saved.')
    }
    return <tr><td className={td}>{label}{err && <p role="alert" className="text-xs text-bad">{err}</p>}</td>
      {kind === 'ratio' ? <><td className={td}><Input aria-label={`${label} numerator`} className="w-24" value={a} onChange={(e) => setA(e.target.value)} /></td><td className={td}><Input aria-label={`${label} denominator`} className="w-24" value={b} onChange={(e) => setB(e.target.value)} /></td><td className={td}>{res}</td></>
        : <td className={td}><Input aria-label={`${label} value`} className="w-28" value={val} onChange={(e) => setVal(e.target.value)} /></td>}
      <td className={td}><Button small onClick={save}>Save</Button></td></tr>
  }

  function Results() {
    const pr = projectResult(d, m!)
    const teams = d.teams.filter((t) => m!.teamIds.includes(t.id))
    return (
      <div className="space-y-2"><TableWrap><table className="w-full"><thead><tr><th className={th}>Team</th>{DIMENSIONS.map((x) => <th key={x} className={th}>{DIMENSION_INFO[x].label}</th>)}<th className={th}>Respondents</th></tr></thead>
        <tbody>{teams.map((t) => { const r = teamResult(d, m!, t.id); return <tr key={t.id}><td className={td}>{t.name}</td>{DIMENSIONS.map((x) => <td key={x} className={td}>{r.dims[x].suppressed ? <span className="text-sub" title={`Fewer than ${d.project.minGroupSize} respondents`}>Hidden (n&lt;{d.project.minGroupSize})</span> : r.source === 'none' ? <span className="text-sub">No data</span> : fmt(r.dims[x].score)}</td>)}<td className={td}>{r.respondents ?? 'unknown'}</td></tr> })}
          <tr className="bg-muted font-medium"><td className={td}>All teams</td>{DIMENSIONS.map((x) => <td key={x} className={td}>{fmt(pr.scores[x])}</td>)}<td className={td} /></tr></tbody></table></TableWrap>
        <p className="text-xs text-sub">Results update automatically as data is added. Missing values are excluded, never treated as zero.</p></div>
    )
  }
}
