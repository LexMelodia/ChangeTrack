import { useState } from 'react'
import { createBackup, previewBackup, restoreProjects, restoreWorkspace, type BackupPreview } from '../exchange/backup'
import { resetDemo } from '../db/demo'
import { useData } from './app'
import { Button, Card, TableWrap, td, th, useFeedback } from './kit'
import { download, slug } from './download'

export async function downloadBackup(scope: string, name: string) {
  const b = await createBackup(scope)
  download(`changetrack-backup-${slug(name)}-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(b, null, 2), 'application/json')
}

export function BackupPanel() {
  const d = useData()
  const { confirm, toast } = useFeedback()
  const [preview, setPreview] = useState<BackupPreview | null>(null)
  const [mode, setMode] = useState<'replace' | 'copy'>('copy')
  const backupFirst = <Button small onClick={() => downloadBackup('workspace', 'workspace')}>Download a backup first</Button>

  const choose = async (f: File | undefined) => {
    if (!f) return
    setPreview(await previewBackup(await f.text()))
  }
  const restore = async () => {
    const b = preview!.backup!
    if (b.scope === 'workspace') {
      if (!(await confirm({ title: 'Replace the whole workspace?', danger: true, confirmLabel: 'Replace workspace', body: <div className="space-y-2"><p>All projects, measurements, responses and settings currently in this browser will be replaced by the backup. This cannot be undone.</p>{backupFirst}</div> }))) return
      await restoreWorkspace(b)
    } else {
      const conflicts = preview!.projects.filter((p) => p.exists)
      if (mode === 'replace' && conflicts.length && !(await confirm({ title: 'Replace existing project?', danger: true, confirmLabel: 'Replace project', body: <div className="space-y-2"><p>“{conflicts[0].name}” already exists and will be overwritten with the backup version.</p>{backupFirst}</div> }))) return
      await restoreProjects(b, mode)
    }
    toast('Backup restored.'); setPreview(null)
  }
  return (
    <div className="space-y-4">
      <Card className="p-4"><h3 className="font-semibold">Back up</h3><p className="mb-3 text-sm text-sub">A JSON file with everything in this browser (or just this project). Keep it somewhere safe: it contains your data, including any individual responses.</p>
        <div className="flex flex-wrap gap-2"><Button variant="primary" onClick={() => downloadBackup('workspace', 'workspace')}>Download full workspace backup</Button><Button onClick={() => downloadBackup(d.project.id, d.project.name)}>Download this project only</Button></div></Card>
      <Card className="p-4"><h3 className="font-semibold">Restore</h3><p className="mb-3 text-sm text-sub">Choose a backup file to preview it. Nothing changes until you confirm.</p>
        <input type="file" accept=".json,application/json" aria-label="Choose backup file" onChange={(e) => choose(e.target.files?.[0])} className="text-sm" />
        {preview && (preview.ok ? <div className="mt-3 space-y-2 text-sm">
          <p>This is a <strong>{preview.backup!.scope}</strong> backup created {new Date(preview.backup!.exportedAt).toLocaleString('en-GB')}.</p>
          <TableWrap><table className="w-full"><thead><tr><th className={th}>Project in backup</th><th className={th}>Status</th></tr></thead><tbody>{preview.projects.map((p) => <tr key={p.id}><td className={td}>{p.name}</td><td className={td}>{p.exists ? 'Already exists here' : 'New'}</td></tr>)}</tbody></table></TableWrap>
          <p className="text-sub">{Object.entries(preview.counts).filter(([, n]) => n).map(([k, n]) => `${n} ${k}`).join(' · ')}</p>
          {preview.backup!.scope === 'project' && preview.projects.some((p) => p.exists) && <fieldset><legend className="font-medium">A project with the same ID exists</legend>
            <label className="mr-4"><input type="radio" checked={mode === 'copy'} onChange={() => setMode('copy')} /> Restore as a separate copy (recommended)</label><label><input type="radio" checked={mode === 'replace'} onChange={() => setMode('replace')} /> Replace the existing project</label></fieldset>}
          <div className="flex gap-2"><Button variant="primary" onClick={restore}>{preview.backup!.scope === 'workspace' ? 'Replace workspace with this backup' : 'Restore project'}</Button><Button onClick={() => setPreview(null)}>Cancel</Button></div></div>
          : <p role="alert" className="mt-3 rounded-md bg-bad-soft px-3 py-2 text-sm text-bad">{preview.errors.join(' ')}</p>)}</Card>
      <Card className="p-4"><h3 className="font-semibold">Demo data</h3><p className="mb-3 text-sm text-sub">Re-create the three fictional demo projects. Your own projects are not touched; edits you made to the demo projects are lost.</p>
        <Button onClick={async () => { if (await confirm({ title: 'Reset the demo projects?', confirmLabel: 'Reset demo', danger: true, body: <div className="space-y-2"><p>The demo projects will be deleted and re-created. Your own projects stay as they are.</p>{backupFirst}</div> })) { await resetDemo(); toast('Demo projects reset.') } }}>Reset demo data</Button></Card>
    </div>
  )
}
