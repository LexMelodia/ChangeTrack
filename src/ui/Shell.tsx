import { BarChart3, BookOpen, ChevronDown, ClipboardList, FileText, FolderKanban, LayoutDashboard, ListChecks, Menu, Moon, PanelLeftClose, PanelLeftOpen, Search, Settings as Cog, Sun, TrendingUp, Upload } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { db } from '../db/db'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from './app'
import { Badge, Button, Dialog, cx } from './kit'
import { NewAssessmentDialog } from './NewAssessment'
import { ImportWizard } from './ImportWizard'
import { TemplateDialog } from './TemplateDialog'
import { ProjectWizard } from './ProjectWizard'

const NAV = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/assessments', label: 'Assessments', icon: ClipboardList },
  { to: '/progress', label: 'Progress', icon: TrendingUp },
  { to: '/actions', label: 'Actions', icon: ListChecks },
]

function ProjectMenu() {
  const { projects, data, selectProject, openDialog } = useApp()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', h); document.addEventListener('keydown', k)
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('keydown', k) }
  }, [open])
  const active = projects.filter((p) => p.status === 'active')
  return (
    <div ref={ref} className="relative min-w-0">
      <button onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label="Project selector"
        className="flex h-9 max-w-[min(60vw,22rem)] items-center gap-2 rounded-md border border-line bg-surface px-3 text-sm font-medium hover:bg-muted">
        <FolderKanban size={15} className="shrink-0 text-sub" /><span className="truncate">{data?.project.name ?? 'No project'}</span><ChevronDown size={14} className="shrink-0 text-sub" />
      </button>
      {open && (
        <div role="menu" className="absolute left-0 top-10 z-30 w-80 max-w-[90vw] rounded-lg border border-line bg-surface p-1 shadow-lg">
          <p className="px-2 py-1 text-xs font-semibold uppercase tracking-wide text-sub">Projects</p>
          {active.map((p) => (
            <button role="menuitem" key={p.id} onClick={() => { selectProject(p.id); setOpen(false); nav('/') }} className={cx('flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted', p.id === data?.project.id && 'bg-accent-soft')}>
              <span className="truncate">{p.name}</span>{p.isDemo && <Badge>Demo</Badge>}
            </button>
          ))}
          <div className="my-1 border-t border-line" />
          <button role="menuitem" onClick={() => { setOpen(false); openDialog('newProject') }} className="w-full rounded px-2 py-1.5 text-left text-sm hover:bg-muted">+ New project…</button>
          <button role="menuitem" onClick={() => { setOpen(false); nav('/projects') }} className="w-full rounded px-2 py-1.5 text-left text-sm hover:bg-muted">Manage projects…</button>
        </div>
      )}
    </div>
  )
}

function Palette() {
  const { dialog, closeDialog, projects, selectProject, openDialog, theme, setTheme } = useApp()
  const nav = useNavigate()
  const viewsQ = useLiveQuery(() => db.views.toArray(), [])
  const views = useMemo(() => viewsQ ?? [], [viewsQ])
  const [q, setQ] = useState('')
  const [idx, setIdx] = useState(0)
  const cmds = useMemo(() => {
    const go = (label: string, to: string) => ({ label, run: () => nav(to) })
    return [
      go('Go to Overview', '/'), go('Go to Assessments', '/assessments'), go('Go to Progress', '/progress'), go('Go to Actions', '/actions'),
      go('Go to Reports & exports', '/reports'), go('Go to Settings', '/settings'), go('Go to Projects', '/projects'), go('Go to How it works', '/guide'),
      { label: 'New assessment', run: () => openDialog('newAssessment') }, { label: 'New action', run: () => nav('/actions?new=1') },
      { label: 'Import data', run: () => openDialog('import') }, { label: 'Download a template', run: () => openDialog('template') },
      { label: 'New project', run: () => openDialog('newProject') },
      { label: `Switch theme (currently ${theme})`, run: () => setTheme(theme === 'dark' ? 'light' : 'dark') },
      ...projects.filter((p) => p.status === 'active').map((p) => ({ label: `Switch to project: ${p.name}`, run: () => { selectProject(p.id); nav('/') } })),
      ...views.map((v) => ({ label: `Saved view: ${v.name}`, run: () => nav(v.path) })),
    ]
  }, [nav, openDialog, projects, selectProject, setTheme, theme, views])
  const list = cmds.filter((c) => c.label.toLowerCase().includes(q.toLowerCase()))
  const run = (i: number) => { const c = list[i]; if (c) { closeDialog(); c.run() } }
  useEffect(() => { setIdx(0) }, [q])
  useEffect(() => { if (dialog.name === 'palette') setQ('') }, [dialog.name])
  return (
    <Dialog open={dialog.name === 'palette'} onClose={closeDialog} title="Command palette" description="Type to find a page or action.">
      <input autoFocus aria-label="Search commands" placeholder="Type a command…" value={q} onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(i + 1, list.length - 1)) } else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)) } else if (e.key === 'Enter') run(idx) }}
        className="mb-2 h-10 w-full rounded-md border border-line bg-surface px-3 text-sm" />
      <ul role="listbox" className="max-h-72 overflow-y-auto">
        {list.map((c, i) => <li key={c.label} role="option" aria-selected={i === idx}><button onClick={() => run(i)} className={cx('w-full rounded px-3 py-2 text-left text-sm', i === idx ? 'bg-accent-soft' : 'hover:bg-muted')}>{c.label}</button></li>)}
        {!list.length && <li className="px-3 py-2 text-sm text-sub">No matching command.</li>}
      </ul>
    </Dialog>
  )
}

export function Shell(): ReactNode {
  const { setTheme, openDialog, data, theme } = useApp()
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('changetrack.sidebar') === '1')
  const [mobile, setMobile] = useState(false)
  const loc = useLocation()
  useEffect(() => { setMobile(false) }, [loc.pathname])
  useEffect(() => { localStorage.setItem('changetrack.sidebar', collapsed ? '1' : '0') }, [collapsed])
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openDialog('palette') } }
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h)
  }, [openDialog])
  const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)

  const link = (to: string, label: string, Icon: typeof Cog, end?: boolean) => (
    <NavLink key={to} to={to} end={end} title={label} className={({ isActive }) => cx('flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium', isActive ? 'bg-accent-soft text-accent' : 'text-fg hover:bg-muted', collapsed && 'lg:justify-center lg:px-0')}>
      <Icon size={17} className="shrink-0" /><span className={cx(collapsed && 'lg:sr-only')}>{label}</span>
    </NavLink>
  )
  const sidebar = (
    <nav aria-label="Primary" className="flex h-full flex-col gap-1 p-3">
      <div className={cx('mb-3 flex items-center gap-2 px-1.5', collapsed && 'lg:justify-center')}>
        <span className="grid h-7 w-7 place-items-center rounded-md bg-accent text-accent-fg"><BarChart3 size={16} /></span>
        <span className={cx('text-[15px] font-semibold', collapsed && 'lg:sr-only')}>ChangeTrack</span>
      </div>
      {NAV.map((n) => link(n.to, n.label, n.icon, n.end))}
      <div className="my-2 border-t border-line" />
      {link('/reports', 'Reports & exports', FileText)}
      <button onClick={() => { setMobile(false); openDialog('import') }} title="Import data" className={cx('flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium text-fg hover:bg-muted', collapsed && 'lg:justify-center lg:px-0')}>
        <Upload size={17} className="shrink-0" /><span className={cx(collapsed && 'lg:sr-only')}>Import data</span>
      </button>
      {link('/guide', 'How it works', BookOpen)}
      <div className="mt-auto flex flex-col gap-1">
        {link('/settings', 'Settings', Cog)}
        <button onClick={() => setCollapsed((c) => !c)} className="hidden h-9 items-center gap-2.5 rounded-md px-2.5 text-sm text-sub hover:bg-muted lg:flex" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
          {collapsed ? <PanelLeftOpen size={17} /> : <><PanelLeftClose size={17} /> Collapse</>}
        </button>
      </div>
    </nav>
  )
  return (
    <div className="flex min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-surface focus:px-3 focus:py-2">Skip to content</a>
      <aside className={cx('no-print sticky top-0 hidden h-screen shrink-0 border-r border-line bg-surface lg:block', collapsed ? 'w-[60px]' : 'w-[220px]')}>{sidebar}</aside>
      {mobile && (
        <div className="no-print fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMobile(false)} />
          <aside className="absolute left-0 top-0 h-full w-64 border-r border-line bg-surface">{sidebar}</aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-line bg-bg/90 px-3 backdrop-blur sm:px-5">
          <Button variant="ghost" className="lg:hidden" aria-label="Open navigation" onClick={() => setMobile(true)}><Menu size={18} /></Button>
          <ProjectMenu />
          {data?.project.isDemo && <span className="hidden sm:inline"><Badge tone="accent">Fictional demo data</Badge></span>}
          <div className="ml-auto flex items-center gap-1.5">
            <Button variant="secondary" small onClick={() => openDialog('palette')} aria-label="Open command palette"><Search size={14} /><span className="hidden sm:inline">Search</span><kbd className="hidden rounded bg-muted px-1 text-[11px] text-sub sm:inline">Ctrl K</kbd></Button>
            <Button variant="ghost" small aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'} onClick={() => setTheme(dark ? 'light' : 'dark')}>{dark ? <Sun size={16} /> : <Moon size={16} />}</Button>
          </div>
        </header>
        <main id="main" className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8"><Outlet /></main>
      </div>
      <Palette />
      <NewAssessmentDialog />
      <ImportWizard />
      <TemplateDialog />
      <ProjectWizard />
    </div>
  )
}
