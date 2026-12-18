import { Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { deleteAction, saveAction } from '../db/ops'
import { completed, fmt, fmtDelta, isOverdue, reviewAction, teamFindings } from '../domain/calc'
import { SUGGESTIONS } from '../domain/defaults'
import { ACTION_STATUS, DIMENSIONS, DIMENSION_INFO, type Action, type ActionStatus, type Dimension } from '../domain/types'
import { useData } from '../ui/app'
import { Badge, Button, Dialog, Empty, Field, Input, PageHeader, Select, TableWrap, Tabs, Textarea, td, th, useFeedback } from '../ui/kit'
import { ISO, dimLabel } from '../ui/shared'

type Draft = Partial<Action> & { title: string }
const blank = (): Draft => ({ title: '', teamId: null, dimension: null, owner: '', dueDate: '', status: 'planned', priority: 'medium', description: '', expectedOutcome: '', successCriterion: '', reviewMeasurementId: null })

export function Actions() {
  const d = useData()
  const { toast, confirm } = useFeedback()
  const [params, setParams] = useSearchParams()
  const [editing, setEditing] = useState<Draft | null>(null)
  const fTeam = params.get('ft') ?? ''
  const fDim = params.get('fd') ?? ''
  const fStatus = params.get('fs') ?? ''
  const fPrio = params.get('fp') ?? ''
  const setF = (k: string, v: string) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); setParams(n, { replace: true }) }

  useEffect(() => {
    if (params.get('new')) {
      const dim = params.get('dim') as Dimension | null
      const s = dim ? SUGGESTIONS.find((x) => x.dimension === dim) : null
      setEditing({ ...blank(), teamId: params.get('team'), dimension: dim, ...(s ? { title: s.title, description: s.description, expectedOutcome: s.expectedOutcome, successCriterion: s.successCriterion } : {}) })
      const n = new URLSearchParams(params); ['new', 'team', 'dim'].forEach((k) => n.delete(k)); setParams(n, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.get('new')])

  const list = d.actions.filter((a) => (!fTeam || (fTeam === 'all' ? !a.teamId : a.teamId === fTeam)) && (!fDim || a.dimension === fDim) && (!fStatus || a.status === fStatus) && (!fPrio || a.priority === fPrio))
    .sort((a, b) => (isOverdue(b) ? 1 : 0) - (isOverdue(a) ? 1 : 0) || (a.dueDate || '9999').localeCompare(b.dueDate || '9999'))
  const filtered = fTeam || fDim || fStatus || fPrio

  return (
    <div>
      <PageHeader title="Actions" subtitle="Plan what to do about the findings, track progress, and later review what the next measurement shows."
        actions={<Button variant="primary" onClick={() => setEditing(blank())}><Plus size={16} /> New action</Button>} />
      <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Select aria-label="Filter by team" value={fTeam} onChange={(e) => setF('ft', e.target.value)}><option value="">All teams</option><option value="all">Whole project</option>{d.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
        <Select aria-label="Filter by dimension" value={fDim} onChange={(e) => setF('fd', e.target.value)}><option value="">All dimensions</option>{DIMENSIONS.map((x) => <option key={x} value={x}>{DIMENSION_INFO[x].label}</option>)}</Select>
        <Select aria-label="Filter by status" value={fStatus} onChange={(e) => setF('fs', e.target.value)}><option value="">All statuses</option>{(Object.keys(ACTION_STATUS) as ActionStatus[]).map((s) => <option key={s} value={s}>{ACTION_STATUS[s]}</option>)}</Select>
        <Select aria-label="Filter by priority" value={fPrio} onChange={(e) => setF('fp', e.target.value)}><option value="">All priorities</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></Select>
        {filtered ? <Button onClick={() => setParams({}, { replace: true })}>Reset filters</Button> : null}
      </div>
      {list.length === 0 ? (
        <Empty title={filtered ? 'No actions match these filters' : 'No actions yet'} action={<Button variant="primary" onClick={() => setEditing(blank())}>New action</Button>}>{filtered ? 'Try resetting the filters.' : 'Start from a finding, a suggestion or a blank form.'}</Empty>
      ) : (
        <TableWrap><table className="w-full"><thead><tr><th className={th}>Action</th><th className={th}>Team</th><th className={th}>Dimension</th><th className={th}>Owner</th><th className={th}>Due</th><th className={th}>Status</th><th className={th}>Priority</th><th className={th}>Review</th><th className={th} /></tr></thead>
          <tbody>{list.map((a) => { const rv = reviewAction(d, a); return (
            <tr key={a.id}><td className={`${td} min-w-56 font-medium`}>{a.title}</td><td className={td}>{d.teams.find((t) => t.id === a.teamId)?.name ?? 'All teams'}</td><td className={td}>{dimLabel(a.dimension)}</td><td className={td}>{a.owner || '—'}</td>
              <td className={`${td} whitespace-nowrap`}>{ISO(a.dueDate)} {isOverdue(a) && <Badge tone="bad">Overdue</Badge>}</td>
              <td className={td}><Select aria-label={`Status of ${a.title}`} className="w-36" value={a.status} onChange={async (e) => { await saveAction({ ...a, status: e.target.value as ActionStatus }); toast('Status updated.') }}>{(Object.keys(ACTION_STATUS) as ActionStatus[]).map((s) => <option key={s} value={s}>{ACTION_STATUS[s]}</option>)}</Select></td>
              <td className={td}><Badge tone={a.priority === 'high' ? 'bad' : a.priority === 'medium' ? 'warn' : 'neutral'}>{a.priority}</Badge></td>
              <td className={`${td} text-xs text-sub`}>{rv?.comparable ? `${fmt(rv.from)} → ${fmt(rv.to)}` : a.reviewMeasurementId ? 'Not comparable' : '—'}</td>
              <td className={`${td} whitespace-nowrap`}><Button small variant="ghost" onClick={() => setEditing(a)}>Edit</Button><Button small variant="ghost" onClick={async () => { if (await confirm({ title: 'Delete this action?', danger: true, confirmLabel: 'Delete', body: <p>“{a.title}” will be removed.</p> })) { await deleteAction(a.id); toast('Action deleted.') } }}>Delete</Button></td></tr>) })}</tbody></table></TableWrap>)}
      {editing && <ActionForm key={editing.id ?? 'new'} initial={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function ActionForm({ initial, onClose }: { initial: Draft; onClose: () => void }) {
  const d = useData()
  const { toast } = useFeedback()
  const isNew = !initial.id
  const [a, setA] = useState<Draft>(initial)
  const [source, setSource] = useState<'blank' | 'finding' | 'library'>('blank')
  const [more, setMore] = useState(Boolean(initial.description || initial.expectedOutcome || initial.successCriterion || initial.reviewMeasurementId))
  const ms = completed(d)
  const latest = ms[ms.length - 1]
  const findings = latest ? teamFindings(d, latest, ms.length > 1 ? ms[0] : null) : []
  const set = (p: Partial<Draft>) => setA({ ...a, ...p })
  const apply = (dim: Dimension, teamId: string | null) => {
    const s = SUGGESTIONS.find((x) => x.dimension === dim)!
    setA({ ...a, dimension: dim, teamId, title: s.title, description: s.description, expectedOutcome: s.expectedOutcome, successCriterion: s.successCriterion })
    setMore(true)
  }
  const save = async () => { await saveAction({ ...a, projectId: d.project.id, title: a.title.trim() }); toast(isNew ? 'Action created.' : 'Action saved.'); onClose() }
  const rv = a.id ? reviewAction(d, a as Action) : null
  const sug = a.dimension ? SUGGESTIONS.find((x) => x.dimension === a.dimension) : null
  return (
    <Dialog open onClose={onClose} wide title={isNew ? 'New action' : 'Edit action'} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!a.title.trim()} onClick={save}>Save action</Button></>}>
      <div className="space-y-4">
        {isNew && <Tabs value={source} onChange={setSource} tabs={[{ id: 'blank', label: 'Blank' }, { id: 'finding', label: 'From a finding' }, { id: 'library', label: 'Suggestion library' }]} />}
        {source === 'finding' && (findings.length ? <ul className="space-y-1">{findings.map((f) => <li key={f.team.id}><button className="w-full rounded-md border border-line px-3 py-2 text-left text-sm hover:bg-muted" onClick={() => { apply(f.barrier.dimension, f.team.id); setSource('blank') }}><strong>{f.team.name}</strong> · {dimLabel(f.barrier.dimension)} {fmt(f.barrier.score)}</button></li>)}</ul> : <p className="text-sm text-sub">No team is currently flagged. Use the suggestion library or a blank form.</p>)}
        {source === 'library' && <ul className="space-y-1">{SUGGESTIONS.map((s) => <li key={s.dimension}><button className="w-full rounded-md border border-line px-3 py-2 text-left text-sm hover:bg-muted" onClick={() => { apply(s.dimension, a.teamId ?? null); setSource('blank') }}><strong>{DIMENSION_INFO[s.dimension].label}:</strong> {s.title}<span className="block text-xs text-sub">{s.rationale}</span></button></li>)}</ul>}
        {source === 'blank' && <>
          {sug && <p className="rounded-md bg-accent-soft px-3 py-2 text-sm"><strong>Why this suggestion:</strong> {sug.rationale} The text below is only a starting point; edit it freely. Nothing is saved until you press Save.</p>}
          <Field label="Title"><Input autoFocus value={a.title} onChange={(e) => set({ title: e.target.value })} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Team"><Select value={a.teamId ?? ''} onChange={(e) => set({ teamId: e.target.value || null })}><option value="">Whole project</option>{d.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
            <Field label="Dimension"><Select value={a.dimension ?? ''} onChange={(e) => set({ dimension: (e.target.value || null) as Dimension | null })}><option value="">Not specific</option>{DIMENSIONS.map((x) => <option key={x} value={x}>{DIMENSION_INFO[x].label}</option>)}</Select></Field>
            <Field label="Owner (role or alias)"><Input value={a.owner ?? ''} onChange={(e) => set({ owner: e.target.value })} /></Field>
            <Field label="Due date"><Input type="date" value={a.dueDate ?? ''} onChange={(e) => set({ dueDate: e.target.value })} /></Field>
            <Field label="Status"><Select value={a.status} onChange={(e) => set({ status: e.target.value as ActionStatus })}>{(Object.keys(ACTION_STATUS) as ActionStatus[]).map((s) => <option key={s} value={s}>{ACTION_STATUS[s]}</option>)}</Select></Field>
            <Field label="Priority"><Select value={a.priority} onChange={(e) => set({ priority: e.target.value as Action['priority'] })}><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></Select></Field>
          </div>
          <button type="button" className="text-sm font-medium text-accent hover:underline" onClick={() => setMore(!more)} aria-expanded={more}>{more ? 'Hide' : 'Show'} optional details</button>
          {more && <div className="space-y-3">
            <Field label="Description"><Textarea value={a.description ?? ''} onChange={(e) => set({ description: e.target.value })} /></Field>
            <Field label="Expected outcome"><Textarea value={a.expectedOutcome ?? ''} onChange={(e) => set({ expectedOutcome: e.target.value })} /></Field>
            <Field label="Measurable success criterion"><Input value={a.successCriterion ?? ''} onChange={(e) => set({ successCriterion: e.target.value })} /></Field>
            <Field label="Review against measurement" hint="Choose a later measurement to compare this team and dimension before and after."><Select value={a.reviewMeasurementId ?? ''} onChange={(e) => set({ reviewMeasurementId: e.target.value || null })}><option value="">No review yet</option>{d.measurements.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
            {rv && <p className="rounded-md bg-muted px-3 py-2 text-sm">{rv.comparable ? <>Between “{rv.fromName}” and “{rv.toName}”, {dimLabel(a.dimension ?? null)}{a.teamId ? ` for ${d.teams.find((t) => t.id === a.teamId)?.name}` : ''} changed from {fmt(rv.from)} to {fmt(rv.to)}{rv.from != null && rv.to != null ? ` (${fmtDelta(rv.to - rv.from)} points)` : ''}. Other factors may also have contributed; this does not show that the action caused the change.</> : rv.reason}</p>}
          </div>}
        </>}
      </div>
    </Dialog>
  )
}
