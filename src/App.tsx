import type { ReactElement } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { Shell } from './ui/Shell'
import { useApp } from './ui/app'
import { Overview } from './pages/Overview'
import { Assessments } from './pages/Assessments'
import { MeasurementPage } from './pages/Measurement'
import { Progress } from './pages/Progress'
import { Actions } from './pages/Actions'
import { Reports } from './pages/Reports'
import { Settings } from './pages/Settings'
import { Projects } from './pages/Projects'
import { Guide } from './pages/Guide'
import { Button, Empty } from './ui/kit'
import { resetDemo } from './db/demo'

export default function App() {
  const { data, openDialog } = useApp()
  const guard = (el: ReactElement) => data ? el : (
    <Empty title="No project yet" action={<div className="flex justify-center gap-2"><Button variant="primary" onClick={() => openDialog('newProject')}>Create a project</Button><Button onClick={() => resetDemo()}>Explore the demo</Button></div>}>
      Create a project or explore the fictional demo to get started.
    </Empty>
  )
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={guard(<Overview />)} />
        <Route path="assessments" element={guard(<Assessments />)} />
        <Route path="assessments/:mid" element={guard(<MeasurementPage />)} />
        <Route path="progress" element={guard(<Progress />)} />
        <Route path="actions" element={guard(<Actions />)} />
        <Route path="reports" element={guard(<Reports />)} />
        <Route path="settings" element={guard(<Settings />)} />
        <Route path="guide" element={<Guide />} />
        <Route path="projects" element={<Projects />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
