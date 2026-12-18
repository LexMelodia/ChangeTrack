import { useState } from 'react'
import { buildTemplate, instructionsText, type TemplateInput } from '../exchange/template'
import type { Format, RecordType } from '../exchange/model'
import { today } from '../domain/calc'
import { nowIso, type Measurement } from '../domain/types'
import { useApp } from './app'
import { Button, Dialog, Field, Select, useFeedback } from './kit'
import { download, slug } from './download'
import { SampleFiles } from './SampleFiles'

export function TemplateDialog() {
  const { dialog, closeDialog, data } = useApp()
  const { toast } = useFeedback()
  const [mid, setMid] = useState('')
  const [rt, setRt] = useState<RecordType>('responses')
  const [kind, setKind] = useState<'blank' | 'example'>('blank')
  const [format, setFormat] = useState<Format>('xlsx')
  const [teamIds, setTeamIds] = useState<string[] | null>(null)
  const [busy, setBusy] = useState(false)
  if (!data || dialog.name !== 'template') return null
  const teams = data.teams.filter((t) => !t.archived)
  const ms = [...data.measurements].sort((a, b) => (a.status === b.status ? b.date.localeCompare(a.date) : a.status === 'draft' ? -1 : 1))
  const sel = mid || ms.find((m) => m.status === 'draft')?.id || ms[0]?.id || 'new'
  const build = (): TemplateInput => {
    const v = data.versions[data.versions.length - 1]
    const existing = data.measurements.find((m) => m.id === sel)
    const m: Measurement = existing ?? { id: 'new_measurement', projectId: data.project.id, name: 'New assessment', date: today(), status: 'draft', questionnaireVersionId: v.id, teamIds: teams.map((t) => t.id), createdAt: nowIso(), updatedAt: nowIso() }
    const version = data.versions.find((x) => x.id === m.questionnaireVersionId) ?? v
    const chosen = teamIds ?? m.teamIds
    return { project: data.project, version, measurement: m, teams: data.teams.filter((t) => chosen.includes(t.id) && m.teamIds.includes(t.id) || (!existing && chosen.includes(t.id))), recordType: rt, example: kind === 'example' }
  }
  const run = async () => {
    setBusy(true)
    try { const t = await buildTemplate(build(), format); download(`${slug(data.project.name)}-${t.name}`, t.data, t.mime); toast('Template downloaded.') } finally { setBusy(false) }
  }
  const input = build()
  return (
    <Dialog open onClose={closeDialog} title="Download a template" description="Fill it in, then use Import data. Templates keep stable question IDs so they can be re-imported."
      footer={<><Button onClick={closeDialog}>Close</Button>
        <Button onClick={() => download('changetrack-template-instructions.txt', instructionsText(input), 'text/plain')}>Instructions (.txt)</Button>
        <Button variant="primary" disabled={busy} onClick={run}>{busy ? 'Preparing…' : 'Download template'}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Assessment"><Select value={sel} onChange={(e) => { setMid(e.target.value); setTeamIds(null) }}>
          {ms.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.status})</option>)}<option value="new">New assessment (created on import)</option></Select></Field>
        <Field label="Format"><Select value={format} onChange={(e) => setFormat(e.target.value as Format)}>
          <option value="xlsx">Excel (.xlsx)</option><option value="csv">CSV (.csv)</option><option value="json">JSON (.json)</option><option value="xml">XML (.xml)</option></Select></Field>
        <Field label="Data type"><Select value={rt} onChange={(e) => setRt(e.target.value as RecordType)}>
          <option value="responses">Individual responses</option><option value="aggregate">Team scores (aggregated)</option></Select></Field>
        <Field label="Contents"><Select value={kind} onChange={(e) => setKind(e.target.value as 'blank' | 'example')}>
          <option value="blank">Blank</option><option value="example">With example rows</option></Select></Field>
      </div>
      <details className="mt-3 rounded-md border border-line px-3 py-2"><summary className="cursor-pointer text-sm font-medium">Teams and details</summary>
        <div className="mt-2 text-sm">
          {teams.map((t) => { const cur = teamIds ?? input.teams.map((x) => x.id); return <label key={t.id} className="mr-4 inline-flex items-center gap-1.5"><input type="checkbox" checked={cur.includes(t.id)} onChange={(e) => setTeamIds(e.target.checked ? [...cur, t.id] : cur.filter((x) => x !== t.id))} />{t.name}</label> })}
          <p className="mt-2 text-xs text-sub">Questionnaire version {input.version.version}. {format === 'xlsx' ? 'Sheets: Instructions, Responses or Team Results, Questions, Reference Data' + (kind === 'example' ? ', Examples' : '') + '.' : format === 'csv' ? 'UTF-8 CSV with a header row; use the instructions file for guidance.' : 'Versioned structure with editable examples.'}</p>
        </div>
      </details>
      <SampleFiles />
    </Dialog>
  )
}
