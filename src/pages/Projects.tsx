import { Plus } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { db, loadProjectData } from '../db/db'
import { deleteProject, updateProject } from '../db/ops'
import { PROJECT_KINDS } from '../domain/types'
import { useApp } from '../ui/app'
import { downloadBackup } from '../ui/BackupPanel'
import { Badge, Button, Empty, PageHeader, TableWrap, td, th, useFeedback } from '../ui/kit'
import { useLiveQuery } from 'dexie-react-hooks'

export function Projects() {
  const { projects, data, selectProject, openDialog } = useApp()
  const nav = useNavigate()
  const { confirm, toast } = useFeedback()
  const counts = useLiveQuery(async () => Object.fromEntries(await Promise.all((await db.projects.toArray()).map(async (p) => [p.id, { teams: await db.teams.where('projectId').equals(p.id).count(), ms: await db.measurements.where('projectId').equals(p.id).count() }]))), []) ?? {}
  return (
    <div>
      <PageHeader title="Projects" subtitle="Switch, create, archive or restore projects. Each project has its own teams, questionnaire, measurements and actions."
        actions={<Button variant="primary" onClick={() => openDialog('newProject')}><Plus size={16} /> New project</Button>} />
      {projects.length === 0 ? <Empty title="No projects" action={<Button variant="primary" onClick={() => openDialog('newProject')}>New project</Button>}>Create a project to begin.</Empty> : (
        <TableWrap><table className="w-full"><thead><tr><th className={th}>Project</th><th className={th}>Type</th><th className={th}>Teams</th><th className={th}>Measurements</th><th className={th}>Status</th><th className={th} /></tr></thead>
          <tbody>{projects.map((p) => (
            <tr key={p.id}><td className={`${td} font-medium`}>{p.name} {p.isDemo && <Badge>Demo</Badge>} {data?.project.id === p.id && <Badge tone="accent">Current</Badge>}</td><td className={td}>{PROJECT_KINDS[p.kind]}</td><td className={td}>{counts[p.id]?.teams ?? '…'}</td><td className={td}>{counts[p.id]?.ms ?? '…'}</td>
              <td className={td}>{p.status === 'active' ? <Badge tone="good">Active</Badge> : <Badge>Archived</Badge>}</td>
              <td className={`${td} whitespace-nowrap text-right`}>
                {p.status === 'active' && <Button small onClick={() => { selectProject(p.id); nav('/') }}>Open</Button>}
                {p.status === 'active' && <Button small variant="ghost" onClick={() => { selectProject(p.id); nav('/settings') }}>Edit</Button>}
                <Button small variant="ghost" onClick={async () => { await updateProject(p.id, { status: p.status === 'active' ? 'archived' : 'active' }); toast(p.status === 'active' ? 'Project archived. Its data is kept.' : 'Project restored.') }}>{p.status === 'active' ? 'Archive' : 'Restore'}</Button>
                <Button small variant="ghost" onClick={async () => { await loadProjectData(p.id); if (await confirm({ title: `Delete “${p.name}”?`, danger: true, confirmLabel: 'Delete permanently', body: <div className="space-y-2"><p>This permanently deletes the project and all its data from this browser. Archiving keeps the data instead.</p><Button small onClick={() => downloadBackup(p.id, p.name)}>Download a backup of this project first</Button></div> })) { await deleteProject(p.id); toast('Project deleted.') } }}>Delete</Button></td></tr>))}</tbody></table></TableWrap>)}
    </div>
  )
}
