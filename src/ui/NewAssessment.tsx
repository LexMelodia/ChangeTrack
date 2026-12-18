import { ClipboardCheck, Download, Sheet, Upload } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { createMeasurement } from '../db/ops'
import { today } from '../domain/calc'
import { useApp } from './app'
import { Button, Dialog, Field, Input, Select, cx, useFeedback } from './kit'

type Task = 'questionnaire' | 'scores' | 'template' | 'import'

export function NewAssessmentDialog() {
  const { dialog, closeDialog, data, openDialog } = useApp()
  const nav = useNavigate()
  const { toast } = useFeedback()
  const [task, setTask] = useState<Task | null>(null)
  const [choice, setChoice] = useState('new')
  const [name, setName] = useState('')
  const [date, setDate] = useState(today())
  const [teamIds, setTeamIds] = useState<string[] | null>(null)
  const [versionId, setVersionId] = useState('')
  const open = dialog.name === 'newAssessment'
  if (!data) return null
  const drafts = data.measurements.filter((m) => m.status === 'draft')
  const activeTeams = data.teams.filter((t) => !t.archived)
  const defaultName = `Assessment ${data.measurements.length + 1}`
  const reset = () => { setTask(null); setChoice('new'); setName(''); setTeamIds(null); setVersionId('') }
  const close = () => { reset(); closeDialog() }

  const tiles: { id: Task; icon: typeof Sheet; title: string; text: string }[] = [
    { id: 'questionnaire', icon: ClipboardCheck, title: 'Complete the questionnaire', text: 'Enter individual, pseudonymous responses.' },
    { id: 'scores', icon: Sheet, title: 'Enter team scores', text: 'Type summary scores per team when you only have aggregates.' },
    { id: 'template', icon: Download, title: 'Download a template', text: 'Get a prepared XLSX, CSV, JSON or XML file to fill in.' },
    { id: 'import', icon: Upload, title: 'Import data', text: 'Upload a completed file, check it, then import.' },
  ]
  const go = async () => {
    if (task === 'template' || task === 'import') { close(); openDialog(task); return }
    let id = choice
    if (choice === 'new') {
      const m = await createMeasurement({ projectId: data.project.id, name: name.trim() || defaultName, date, teamIds: teamIds ?? activeTeams.map((t) => t.id), versionId: versionId || data.versions[data.versions.length - 1].id })
      id = m.id
      toast(`Created draft assessment "${m.name}".`)
    }
    close()
    nav(`/assessments/${id}?mode=${task === 'scores' ? 'scores' : 'responses'}`)
  }
  const needsMeasurement = task === 'questionnaire' || task === 'scores'
  return (
    <Dialog open={open} onClose={close} title="New assessment" description={needsMeasurement ? 'Choose where these results belong.' : 'What would you like to do?'}
      footer={task ? <><Button onClick={() => setTask(null)}>Back</Button><Button variant="primary" onClick={go}>{needsMeasurement ? 'Continue' : task === 'template' ? 'Choose template options' : 'Choose a file'}</Button></> : undefined}>
      {!task ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {tiles.map((t) => (
            <button key={t.id} onClick={() => setTask(t.id)} className="flex flex-col gap-1 rounded-lg border border-line p-4 text-left hover:border-accent hover:bg-accent-soft">
              <t.icon size={18} className="text-accent" /><span className="font-medium">{t.title}</span><span className="text-sm text-sub">{t.text}</span>
            </button>
          ))}
        </div>
      ) : needsMeasurement ? (
        <div className="space-y-4">
          {drafts.length > 0 && (
            <Field label="Assessment">
              <Select value={choice} onChange={(e) => setChoice(e.target.value)}>
                <option value="new">Create a new assessment</option>
                {drafts.map((m) => <option key={m.id} value={m.id}>Continue draft: {m.name}</option>)}
              </Select>
            </Field>
          )}
          {choice === 'new' && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Name"><Input value={name} placeholder={defaultName} onChange={(e) => setName(e.target.value)} /></Field>
                <Field label="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
              </div>
              <details className="rounded-md border border-line px-3 py-2">
                <summary className="cursor-pointer text-sm font-medium">Advanced options</summary>
                <div className="mt-3 space-y-3">
                  <Field label="Questionnaire version" hint="The latest published version is used by default.">
                    <Select value={versionId || data.versions[data.versions.length - 1].id} onChange={(e) => setVersionId(e.target.value)}>
                      {data.versions.map((v) => <option key={v.id} value={v.id}>Version {v.version}</option>)}
                    </Select>
                  </Field>
                  <fieldset><legend className="mb-1 text-sm font-medium">Teams included</legend>
                    {activeTeams.map((t) => {
                      const sel = teamIds ?? activeTeams.map((x) => x.id)
                      return <label key={t.id} className={cx('mr-4 inline-flex items-center gap-1.5 text-sm')}><input type="checkbox" checked={sel.includes(t.id)} onChange={(e) => setTeamIds(e.target.checked ? [...sel, t.id] : sel.filter((x) => x !== t.id))} />{t.name}</label>
                    })}
                  </fieldset>
                </div>
              </details>
            </>
          )}
        </div>
      ) : null}
      {!task && <p className="mt-3 text-sm text-sub">Enter responses here or import them from a file (Excel, CSV, JSON, XML). ChangeTrack does not send survey links.</p>}
    </Dialog>
  )
}
