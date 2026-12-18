import { useLiveQuery } from 'dexie-react-hooks'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { db, loadProjectData } from '../db/db'
import { DEMO_PROJECT_ID, ensureSeeded } from '../db/demo'
import type { Project, ProjectData } from '../domain/types'

export type Theme = 'light' | 'dark' | 'system'
export type DialogName = 'newAssessment' | 'import' | 'template' | 'newProject' | 'palette' | null
export interface DialogState { name: DialogName; params?: Record<string, string> }

interface AppApi {
  projects: Project[]
  data: ProjectData | null
  selectProject: (id: string) => void
  theme: Theme
  setTheme: (t: Theme) => void
  dialog: DialogState
  openDialog: (name: Exclude<DialogName, null>, params?: Record<string, string>) => void
  closeDialog: () => void
}
const Ctx = createContext<AppApi>(null!)
export const useApp = () => useContext(Ctx)
export const useData = () => useContext(Ctx).data!

const PREF = { project: 'changetrack.project', theme: 'changetrack.theme' }

function applyTheme(t: Theme) {
  const dark = t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(() => localStorage.getItem(PREF.project))
  const [theme, setThemeState] = useState<Theme>(() => (localStorage.getItem(PREF.theme) as Theme) || 'light')
  const [dialog, setDialog] = useState<DialogState>({ name: null })

  useEffect(() => { ensureSeeded().then(() => setReady(true)).catch((e) => setError(String(e?.message ?? e))) }, [])
  useEffect(() => { applyTheme(theme) }, [theme])

  const projectsQ = useLiveQuery(() => (ready ? db.projects.toArray() : []), [ready])
  const projects = useMemo(() => projectsQ ?? [], [projectsQ])
  const effective = useMemo(() => {
    const active = projects.filter((p) => p.status === 'active')
    return projects.find((p) => p.id === selected) ?? active.find((p) => p.id === DEMO_PROJECT_ID) ?? active[0] ?? projects[0] ?? null
  }, [projects, selected])
  const data = useLiveQuery(() => (effective ? loadProjectData(effective.id) : null), [effective?.id], undefined)

  const selectProject = useCallback((id: string) => { localStorage.setItem(PREF.project, id); setSelected(id) }, [])
  const setTheme = useCallback((t: Theme) => { localStorage.setItem(PREF.theme, t); setThemeState(t) }, [])
  const openDialog = useCallback((name: Exclude<DialogName, null>, params?: Record<string, string>) => setDialog({ name, params }), [])
  const closeDialog = useCallback(() => setDialog({ name: null }), [])

  if (error) return <div className="p-8"><h1 className="text-xl font-semibold">ChangeTrack cannot open its local storage</h1><p className="mt-2 text-sm text-sub">{error}. Check that your browser allows site data (IndexedDB) and is not in a restricted private mode, then reload.</p></div>
  if (!ready || (effective && data === undefined)) return <div className="p-8 text-sm text-sub" role="status">Loading ChangeTrack…</div>
  return <Ctx.Provider value={{ projects, data: data ?? null, selectProject, theme, setTheme, dialog, openDialog, closeDialog }}>{children}</Ctx.Provider>
}
