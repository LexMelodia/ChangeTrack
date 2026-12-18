import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { undoBatch } from '../exchange/commit'
import { deleteMeasurement } from '../db/ops'
import { participation, versionOf } from '../domain/calc'
import { useApp, useData } from '../ui/app'
import { Badge, Button, Empty, PageHeader, TableWrap, Tabs, td, th, useFeedback } from '../ui/kit'
import { QuestionnaireEditor } from '../ui/Questionnaire'
import { ISO } from '../ui/shared'

export function ImportHistory() {
  const d = useData()
  const { toast } = useFeedback()
  if (!d.batches.length) return <Empty title="No imports yet">Imported files appear here. You can undo an import as long as its records were not edited afterwards.</Empty>
  return (
    <TableWrap><table className="w-full"><thead><tr><th className={th}>Date</th><th className={th}>File</th><th className={th}>Type</th><th className={th}>Measurement</th><th className={th}>Records</th><th className={th}>Skipped</th><th className={th}>Status</th><th className={th} /></tr></thead>
      <tbody>{[...d.batches].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((b) => (
        <tr key={b.id}><td className={td}>{ISO(b.createdAt.slice(0, 10))}</td><td className={td}>{b.fileName}</td><td className={td}>{b.recordType === 'responses' ? 'Individual responses' : 'Team scores'}</td>
          <td className={td}>{d.measurements.find((m) => m.id === b.measurementId)?.name ?? '(removed)'}</td><td className={td}>{b.created.length}</td><td className={td}>{b.rejected}</td>
          <td className={td}>{b.status === 'applied' ? <Badge tone="good">Applied</Badge> : <Badge>Undone</Badge>}</td>
          <td className={td}>{b.status === 'applied' && <Button small onClick={async () => { try { await undoBatch(b.id); toast('Import undone.') } catch (e) { toast((e as Error).message) } }}>Undo</Button>}</td></tr>))}</tbody></table></TableWrap>
  )
}

export function Assessments() {
  const d = useData()
  const { openDialog } = useApp()
  const { confirm, toast } = useFeedback()
  const [tab, setTab] = useState<'measurements' | 'questionnaire' | 'imports'>('measurements')
  const ms = [...d.measurements].sort((a, b) => b.date.localeCompare(a.date))
  return (
    <div>
      <PageHeader title="Assessments" subtitle="Measurements are snapshots of how teams feel about the change. Add responses, enter team scores or import a file."
        actions={<><Button onClick={() => openDialog('template')}>Download template</Button><Button variant="primary" onClick={() => openDialog('newAssessment')}><Plus size={16} /> New assessment</Button></>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'measurements', label: 'Measurement history' }, { id: 'questionnaire', label: 'Questionnaire' }, { id: 'imports', label: 'Import history' }]} />
      <div className="pt-4">
        {tab === 'measurements' && (ms.length === 0 ? <Empty title="No measurements yet" action={<Button variant="primary" onClick={() => openDialog('newAssessment')}>New assessment</Button>}>Create your first measurement to start collecting results.</Empty> : (
          <TableWrap><table className="w-full"><thead><tr><th className={th}>Measurement</th><th className={th}>Date</th><th className={th}>Status</th><th className={th}>Version</th><th className={th}>Teams</th><th className={th}>Participation</th><th className={th} /></tr></thead>
            <tbody>{ms.map((m) => { const p = participation(d, m); return (
              <tr key={m.id}><td className={td}><Link className="font-medium text-accent hover:underline" to={`/assessments/${m.id}`}>{m.name}</Link></td><td className={td}>{ISO(m.date)}</td>
                <td className={td}>{m.status === 'completed' ? <Badge tone="good">Completed</Badge> : <Badge tone="warn">Draft</Badge>}</td><td className={td}>v{versionOf(d, m)?.version}</td><td className={td}>{m.teamIds.length}</td>
                <td className={td}>{p.eligible ? `${p.responded}/${p.eligible}` : 'N/A'}</td>
                <td className={`${td} text-right`}><Link className="mr-3 text-sm text-accent hover:underline" to={`/assessments/${m.id}`}>Open</Link>
                  <Button small variant="ghost" onClick={async () => { if (await confirm({ title: `Delete "${m.name}"?`, danger: true, confirmLabel: 'Delete measurement', body: <p>This removes the measurement and all its responses and team scores from this browser. Consider downloading a backup first (Settings → Workspace).</p> })) { await deleteMeasurement(m.id); toast('Measurement deleted.') } }}>Delete</Button></td></tr>) })}</tbody></table></TableWrap>))}
        {tab === 'questionnaire' && <QuestionnaireEditor />}
        {tab === 'imports' && <ImportHistory />}
      </div>
    </div>
  )
}
