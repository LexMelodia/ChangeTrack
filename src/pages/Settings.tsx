import { Plus, Trash2 } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { db } from '../db/db'
import { saveProjectAsTemplate, saveTeam, updateProject } from '../db/ops'
import { newId, nowIso, PROJECT_KINDS, type ProjectKind } from '../domain/types'
import { useApp, useData } from '../ui/app'
import { BackupPanel } from '../ui/BackupPanel'
import { ImportHistory } from './Assessments'
import { QuestionnaireEditor } from '../ui/Questionnaire'
import { Badge, Button, Card, Field, Input, PageHeader, Select, Tabs, Textarea, td, th, TableWrap, useFeedback } from '../ui/kit'

type Tab = 'project' | 'questionnaire' | 'analysis' | 'data' | 'templates' | 'workspace'

export function Settings() {
  const [params, setParams] = useSearchParams()
  const tab = (params.get('tab') as Tab) || 'project'
  return (
    <div>
      <PageHeader title="Settings" subtitle="Project configuration, analysis rules, data tools and workspace options." />
      <Tabs<Tab> value={tab} onChange={(t) => setParams({ tab: t })} tabs={[{ id: 'project', label: 'Project' }, { id: 'questionnaire', label: 'Questionnaire' }, { id: 'analysis', label: 'Analysis' }, { id: 'data', label: 'Data & imports' }, { id: 'templates', label: 'Templates' }, { id: 'workspace', label: 'Workspace' }]} />
      <div className="max-w-5xl pt-4">
        {tab === 'project' && <ProjectTab />}
        {tab === 'questionnaire' && <QuestionnaireEditor />}
        {tab === 'analysis' && <AnalysisTab />}
        {tab === 'data' && <DataTab />}
        {tab === 'templates' && <TemplatesTab />}
        {tab === 'workspace' && <WorkspaceTab />}
      </div>
    </div>
  )
}

function ProjectTab() {
  const d = useData()
  const { toast } = useFeedback()
  const [p, setP] = useState({ name: d.project.name, goal: d.project.goal, kind: d.project.kind, startDate: d.project.startDate, endDate: d.project.endDate })
  const [id, setId] = useState(d.project.id)
  useEffect(() => { if (id !== d.project.id) { setId(d.project.id); setP({ name: d.project.name, goal: d.project.goal, kind: d.project.kind, startDate: d.project.startDate, endDate: d.project.endDate }) } }, [d.project, id])
  const [newTeam, setNewTeam] = useState('')
  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-4"><h2 className="text-lg font-semibold">Project</h2>
        <Field label="Name"><Input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} /></Field>
        <Field label="Goal"><Textarea value={p.goal} onChange={(e) => setP({ ...p, goal: e.target.value })} /></Field>
        <div className="grid gap-3 sm:grid-cols-3"><Field label="Type"><Select value={p.kind} onChange={(e) => setP({ ...p, kind: e.target.value as ProjectKind })}>{Object.entries(PROJECT_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Start date"><Input type="date" value={p.startDate} onChange={(e) => setP({ ...p, startDate: e.target.value })} /></Field><Field label="End date"><Input type="date" value={p.endDate} onChange={(e) => setP({ ...p, endDate: e.target.value })} /></Field></div>
        <Button variant="primary" disabled={!p.name.trim()} onClick={async () => { await updateProject(d.project.id, { ...p, name: p.name.trim() }); toast('Project saved.') }}>Save project</Button></Card>
      <Card className="p-4"><h2 className="mb-2 text-lg font-semibold">Teams</h2><p className="mb-2 text-sm text-sub">The eligible population is used for participation. Archiving a team keeps its history.</p>
        <TableWrap><table className="w-full"><thead><tr><th className={th}>Team</th><th className={th}>Eligible people</th><th className={th} /></tr></thead>
          <tbody>{d.teams.map((t) => <TeamRow key={t.id} id={t.id} />)}</tbody></table></TableWrap>
        <div className="mt-3 flex max-w-md gap-2"><Input aria-label="New team name" placeholder="New team name" value={newTeam} onChange={(e) => setNewTeam(e.target.value)} /><Button disabled={!newTeam.trim()} onClick={async () => { await saveTeam(d.project.id, { name: newTeam }); setNewTeam(''); toast('Team added. Add it to a measurement under Assessments to collect data.') }}><Plus size={14} /> Add team</Button></div></Card>
    </div>
  )
}
function TeamRow({ id }: { id: string }) {
  const d = useData()
  const t = d.teams.find((x) => x.id === id)!
  const { toast } = useFeedback()
  const [name, setName] = useState(t.name)
  const [n, setN] = useState(t.eligible == null ? '' : String(t.eligible))
  const dirty = name !== t.name || n !== (t.eligible == null ? '' : String(t.eligible))
  return <tr><td className={td}><Input aria-label={`Name of ${t.name}`} value={name} onChange={(e) => setName(e.target.value)} />{t.archived && <Badge>Archived</Badge>}</td><td className={td}><Input aria-label={`Eligible people in ${t.name}`} className="w-28" type="number" min={0} value={n} onChange={(e) => setN(e.target.value)} /></td>
    <td className={`${td} whitespace-nowrap`}><Button small disabled={!dirty || !name.trim()} onClick={async () => { await saveTeam(d.project.id, { id: t.id, name: name.trim(), eligible: n === '' ? null : Math.max(0, Math.round(Number(n))) }); toast('Team saved.') }}>Save</Button>
      <Button small variant="ghost" onClick={async () => { await saveTeam(d.project.id, { id: t.id, name: t.name, archived: !t.archived }) }}>{t.archived ? 'Restore' : 'Archive'}</Button></td></tr>
}

function AnalysisTab() {
  const d = useData()
  const { toast } = useFeedback()
  const [w, setW] = useState(String(d.project.warningThreshold))
  const [t, setT] = useState(String(d.project.targetThreshold))
  const [g, setG] = useState(String(d.project.minGroupSize))
  const wn = Number(w), tn = Number(t), gn = Number(g)
  const err = !(wn >= 1 && wn <= 5) ? 'Warning threshold must be between 1 and 5.' : !(tn >= 1 && tn <= 5) ? 'Target must be between 1 and 5.' : wn >= tn ? 'The warning threshold must be lower than the target.' : !(Number.isInteger(gn) && gn >= 1) ? 'Minimum group size must be a whole number of 1 or more.' : ''
  return (
    <Card className="space-y-3 p-4"><h2 className="text-lg font-semibold">Analysis rules</h2>
      <div className="grid gap-3 sm:grid-cols-3"><Field label="Warning threshold (at or below)"><Input type="number" step="0.1" value={w} onChange={(e) => setW(e.target.value)} /></Field><Field label="Target (at or above)"><Input type="number" step="0.1" value={t} onChange={(e) => setT(e.target.value)} /></Field><Field label="Minimum group size" hint="Team results with fewer known valid respondents are hidden."><Input type="number" min={1} value={g} onChange={(e) => setG(e.target.value)} /></Field></div>
      {err && <p role="alert" className="text-sm text-bad">{err}</p>}
      <ul className="list-disc pl-5 text-sm text-sub"><li>A possible barrier is the first dimension, in ADKAR order, at or below the warning threshold, not necessarily the lowest score.</li><li>Teams are combined by respondent counts when every count is known; otherwise an unweighted team average is used and labelled.</li><li>Calculations use unrounded values; displays show one decimal.</li><li>Hiding small groups reduces, but does not remove, the risk of identifying people. Data stays on this device.</li></ul>
      <Button variant="primary" disabled={!!err} onClick={async () => { await updateProject(d.project.id, { warningThreshold: wn, targetThreshold: tn, minGroupSize: gn }); toast('Analysis settings saved.') }}>Save</Button></Card>
  )
}

function DataTab() {
  const d = useData()
  const { openDialog } = useApp()
  const nav = useNavigate()
  const { toast } = useFeedback()
  const maps = useLiveQuery(() => db.mappings.toArray(), []) ?? []
  const [name, setName] = useState('')
  const [unit, setUnit] = useState('people')
  const [kind, setKind] = useState<'ratio' | 'value'>('ratio')
  return (
    <div className="space-y-4">
      <Card className="p-4"><h2 className="mb-1 text-lg font-semibold">Templates and import</h2><p className="mb-3 text-sm text-sub">Excel, CSV, JSON and XML are supported for both individual responses and team scores.</p>
        <div className="flex flex-wrap gap-2"><Button onClick={() => openDialog('template')}>Download a template</Button><Button variant="primary" onClick={() => openDialog('import')}>Import data</Button><Button onClick={() => nav('/reports')}>Export data</Button></div></Card>
      <Card className="p-4"><h2 className="mb-2 text-lg font-semibold">Adoption metrics</h2>
        <ul className="mb-3 text-sm">{d.metrics.map((m) => <li key={m.id} className="flex items-center justify-between border-t border-line py-1.5"><span>{m.name} <span className="text-sub">· {m.kind === 'ratio' ? 'count out of a total' : `value in ${m.unit}`}</span></span><Button small variant="ghost" aria-label={`Remove ${m.name}`} onClick={async () => { await db.observations.where('metricId').equals(m.id).delete(); await db.metrics.delete(m.id); toast('Metric removed.') }}><Trash2 size={14} /></Button></li>)}</ul>
        <div className="grid gap-2 sm:grid-cols-[1fr_9rem_9rem_auto]"><Input aria-label="Metric name" placeholder="Metric name" value={name} onChange={(e) => setName(e.target.value)} /><Select aria-label="Metric type" value={kind} onChange={(e) => setKind(e.target.value as 'ratio' | 'value')}><option value="ratio">Count out of total</option><option value="value">Single value</option></Select><Input aria-label="Unit" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="Unit" />
          <Button disabled={!name.trim()} onClick={async () => { const t = nowIso(); await db.metrics.add({ id: newId('met'), projectId: d.project.id, name: name.trim(), kind, unit, description: '', createdAt: t, updatedAt: t }); setName(''); toast('Metric added.') }}>Add metric</Button></div></Card>
      <Card className="p-4"><h2 className="mb-2 text-lg font-semibold">Saved column mappings</h2>{maps.length ? <ul className="text-sm">{maps.map((m) => <li key={m.id} className="flex items-center justify-between border-t border-line py-1.5"><span>{m.name} <span className="text-sub">· {m.recordType === 'responses' ? 'individual responses' : 'team scores'}</span></span><Button small variant="ghost" onClick={() => db.mappings.delete(m.id)}>Delete</Button></li>)}</ul> : <p className="text-sm text-sub">None yet. You can save a mapping at step 2 of an import.</p>}</Card>
      <div><h2 className="mb-2 text-lg font-semibold">Import history</h2><ImportHistory /></div>
    </div>
  )
}

function TemplatesTab() {
  const d = useData()
  const { toast, confirm } = useFeedback()
  const { openDialog } = useApp()
  const list = useLiveQuery(() => db.templates.toArray(), []) ?? []
  const [name, setName] = useState('')
  return (
    <div className="space-y-4">
      <Card className="p-4"><h2 className="mb-1 text-lg font-semibold">Save this project as a template</h2><p className="mb-3 text-sm text-sub">Keeps teams, questionnaire, metrics and thresholds. No responses or results are saved.</p>
        <div className="flex max-w-lg gap-2"><Input aria-label="Template name" placeholder="Template name" value={name} onChange={(e) => setName(e.target.value)} /><Button variant="primary" disabled={!name.trim()} onClick={async () => { await saveProjectAsTemplate(d.project.id, name); setName(''); toast('Template saved.') }}>Save template</Button></div></Card>
      <Card className="p-4"><h2 className="mb-2 text-lg font-semibold">Saved templates</h2>{list.length ? <ul className="text-sm">{list.map((t) => <li key={t.id} className="flex items-center justify-between border-t border-line py-1.5"><span>{t.name} <span className="text-sub">· {t.teams.length} teams</span></span>
        <span><Button small onClick={() => openDialog('newProject')}>Use in new project</Button><Button small variant="ghost" onClick={async () => { if (await confirm({ title: 'Delete template?', danger: true, confirmLabel: 'Delete', body: <p>“{t.name}” will be removed. Projects created from it are not affected.</p> })) await db.templates.delete(t.id) }}>Delete</Button></span></li>)}</ul> : <p className="text-sm text-sub">No saved templates yet.</p>}</Card>
    </div>
  )
}

function WorkspaceTab() {
  const { theme, setTheme } = useApp()
  const nav = useNavigate()
  const views = useLiveQuery(() => db.views.toArray(), []) ?? []
  return (
    <div className="space-y-4">
      <Card className="max-w-md p-4"><Field label="Theme"><Select value={theme} onChange={(e) => setTheme(e.target.value as 'light' | 'dark' | 'system')}><option value="light">Light</option><option value="dark">Dark</option><option value="system">Match system</option></Select></Field></Card>
      <Card className="p-4"><h2 className="mb-2 text-lg font-semibold">Saved views</h2>{views.length ? <ul className="text-sm">{views.map((v) => <li key={v.id} className="flex items-center justify-between border-t border-line py-1.5"><span>{v.name}</span><span><Button small onClick={() => nav(v.path)}>Open</Button><Button small variant="ghost" onClick={() => db.views.delete(v.id)}>Delete</Button></span></li>)}</ul> : <p className="text-sm text-sub">None yet. Use “Save this view” on the Progress page.</p>}</Card>
      <BackupPanel />
      <p className="text-xs text-sub">All data is stored in this browser only (IndexedDB). Nothing is sent to a server. Clearing site data removes it, so keep backups of anything you need.</p>
    </div>
  )
}
