import { Plus, Trash2 } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { db } from '../db/db'
import { createProject } from '../db/ops'
import { PROJECT_KINDS, type ProjectKind, type ProjectTemplate } from '../domain/types'
import { useApp } from './app'
import { Button, Dialog, Field, Input, Textarea, cx, useFeedback } from './kit'

const STEPS = ['Name & goal', 'Teams', 'Template', 'Review']

export function ProjectWizard() {
  const { dialog, closeDialog } = useApp()
  if (dialog.name !== 'newProject') return null
  return <Wizard onClose={closeDialog} />
}

function Wizard({ onClose }: { onClose: () => void }) {
  const { selectProject } = useApp()
  const nav = useNavigate()
  const { toast } = useFeedback()
  const templates = useLiveQuery(() => db.templates.toArray(), []) ?? []
  const [step, setStep] = useState(0)
  const [name, setName] = useState('')
  const [goal, setGoal] = useState('')
  const [teams, setTeams] = useState([{ name: '', eligible: '' }, { name: '', eligible: '' }])
  const [kind, setKind] = useState<ProjectKind>('custom')
  const [tplId, setTplId] = useState<string | null>(null)
  const tpl: ProjectTemplate | null = templates.find((t) => t.id === tplId) ?? null
  const filledTeams = teams.filter((t) => t.name.trim())
  const valid = [name.trim().length > 0, filledTeams.length > 0, true, true][step]
  const pickTemplate = (t: ProjectTemplate) => { setTplId(t.id); setKind(t.kind); if (!goal) setGoal(t.goal); if (!teams.some((x) => x.name)) setTeams(t.teams.map((x) => ({ name: x.name, eligible: x.eligible == null ? '' : String(x.eligible) }))) }
  const create = async () => {
    const id = await createProject({ name, goal, kind, template: tpl, teams: filledTeams.map((t) => ({ name: t.name, eligible: t.eligible === '' ? null : Math.max(0, Math.round(Number(t.eligible))) })) })
    selectProject(id); toast(`Project "${name.trim()}" created.`); onClose(); nav('/')
  }
  return (
    <Dialog open onClose={onClose} title="New project" description={`Step ${step + 1} of 4 · ${STEPS[step]}`}
      footer={<>{step > 0 && <Button onClick={() => setStep(step - 1)}>Back</Button>}
        {step < 3 ? <Button variant="primary" disabled={!valid} onClick={() => setStep(step + 1)}>Next</Button> : <Button variant="primary" onClick={create}>Create project</Button>}</>}>
      {step === 0 && <div className="space-y-3">
        <Field label="Project name"><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. New expenses system" /></Field>
        <Field label="Goal (optional)" hint="One sentence on what should change."><Textarea value={goal} onChange={(e) => setGoal(e.target.value)} /></Field></div>}
      {step === 1 && <div className="space-y-2">
        <p className="text-sm text-sub">Which teams are affected? Add the number of eligible people if you know it; it is used for participation.</p>
        {teams.map((t, i) => (
          <div key={i} className="flex gap-2">
            <Input aria-label={`Team ${i + 1} name`} placeholder="Team name" value={t.name} onChange={(e) => setTeams(teams.map((x, n) => (n === i ? { ...x, name: e.target.value } : x)))} />
            <Input aria-label={`Team ${i + 1} eligible people`} className="w-28" type="number" min={0} placeholder="Eligible" value={t.eligible} onChange={(e) => setTeams(teams.map((x, n) => (n === i ? { ...x, eligible: e.target.value } : x)))} />
            <Button variant="ghost" aria-label={`Remove team ${i + 1}`} onClick={() => setTeams(teams.filter((_, n) => n !== i))}><Trash2 size={15} /></Button>
          </div>))}
        <Button small onClick={() => setTeams([...teams, { name: '', eligible: '' }])}><Plus size={14} /> Add team</Button></div>}
      {step === 2 && <div className="space-y-2">
        <p className="text-sm text-sub">Pick a starting point. All use the same ten-question ADKAR-style questionnaire, which you can edit later.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {(Object.keys(PROJECT_KINDS) as ProjectKind[]).map((k) => (
            <button key={k} aria-pressed={!tplId && kind === k} onClick={() => { setKind(k); setTplId(null) }} className={cx('rounded-lg border p-3 text-left text-sm', !tplId && kind === k ? 'border-accent bg-accent-soft' : 'border-line hover:bg-muted')}>{PROJECT_KINDS[k]}</button>))}
        </div>
        {templates.length > 0 && <><h3 className="pt-2 text-sm font-semibold">Your saved templates</h3><div className="grid gap-2 sm:grid-cols-2">
          {templates.map((t) => <button key={t.id} aria-pressed={tplId === t.id} onClick={() => pickTemplate(t)} className={cx('rounded-lg border p-3 text-left text-sm', tplId === t.id ? 'border-accent bg-accent-soft' : 'border-line hover:bg-muted')}>{t.name}</button>)}</div></>}</div>}
      {step === 3 && <dl className="space-y-2 text-sm">
        <div><dt className="font-medium">Name</dt><dd>{name}</dd></div>
        {goal && <div><dt className="font-medium">Goal</dt><dd>{goal}</dd></div>}
        <div><dt className="font-medium">Teams</dt><dd>{filledTeams.map((t) => t.name + (t.eligible ? ` (${t.eligible})` : '')).join(', ')}</dd></div>
        <div><dt className="font-medium">Template</dt><dd>{tpl ? tpl.name : PROJECT_KINDS[kind]}</dd></div>
        <p className="text-sub">Defaults: warning threshold ≤ 3.0, target ≥ 4.0, minimum group size 5. You can change these in Settings.</p></dl>}
    </Dialog>
  )
}
