import { ArrowRight, BookOpen, ClipboardList, ListChecks, Printer, RefreshCw, Search } from 'lucide-react'
import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { defaultQuestions } from '../domain/defaults'
import { DIMENSIONS, DIMENSION_INFO } from '../domain/types'
import { useApp } from '../ui/app'
import { ReadingList } from '../ui/HowToRead'
import { Button, Card, PageHeader, cx } from '../ui/kit'
import { SampleFiles } from '../ui/SampleFiles'
import { ADKAR_INTRO, ADKAR_QUESTION_IDS, ADKAR_WHY, DATA_POINTS, GUIDE_INTRO, STEPS, TOC, type StepId } from './guide-content'

const STEP_ICON: Record<StepId, typeof Search> = { measure: ClipboardList, find: Search, act: ListChecks, repeat: RefreshCw }

/* Miniatures: decorative, built from the app's colour tokens so they follow the theme. */
function Mini({ children }: { children: ReactNode }) {
  return <div aria-hidden="true" className="mini w-full max-w-xs select-none rounded-lg border border-line bg-bg p-3 text-xs">{children}</div>
}
function MiniMeasure() {
  return <Mini><p className="text-fg">I understand why this change is being made.</p>
    <div className="mt-2 flex gap-1">{[1, 2, 3, 4, 5].map((n) => <span key={n} className={cx('grid h-6 w-6 place-items-center rounded border', n === 4 ? 'border-accent bg-accent text-accent-fg' : 'border-line bg-surface text-sub')}>{n}</span>)}</div></Mini>
}
function MiniFind() {
  const cells = [4.1, 2.4, 3.6, 3.8, 4.0, 3.5, 4.0, 3.9, 3.7]
  return <Mini>
    <div className="rounded border-l-4 border-l-accent bg-surface px-2 py-1.5"><p className="font-semibold text-accent">Key finding</p><p className="text-fg">Legal may be held back at Desire</p></div>
    <div className="mt-2 grid grid-cols-[auto_repeat(3,1fr)] items-center gap-1">
      <span />{['Awareness', 'Desire', 'Knowledge'].map((h) => <span key={h} title={h} className="truncate text-center text-[10px] text-sub">{h.slice(0, 3)}</span>)}
      {['Legal', 'Tax', 'Finance'].map((r, ri) => <Fragment key={r}><span className="pr-1 text-[10px] text-sub">{r}</span>
        {cells.slice(ri * 3, ri * 3 + 3).map((c, i) => <span key={i} className={cx('grid h-6 place-items-center rounded font-medium', c <= 3 ? 'bg-bad-soft text-bad' : c >= 4 ? 'bg-good-soft text-good' : 'bg-warn-soft text-warn')}>{c.toFixed(1)}</span>)}</Fragment>)}
    </div></Mini>
}
function MiniAct() {
  return <Mini><div className="flex items-start justify-between gap-2 rounded border border-line bg-surface px-2 py-1.5">
    <div><p className="font-medium text-fg">Discuss concerns with the team</p><p className="text-sub">Owner: Legal team lead · due 30 Jun</p></div>
    <span className="rounded bg-warn-soft px-1.5 py-0.5 font-medium text-warn">High</span></div></Mini>
}
function MiniRepeat() {
  return <Mini><p className="text-fg">Score before → after: <strong>2.6 → 3.4</strong></p>
    <svg viewBox="0 0 120 40" className="mt-2 h-10 w-full" role="presentation"><polyline points="4,32 40,26 80,16 116,6" fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      {[[4, 32], [40, 26], [80, 16], [116, 6]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="3" fill="var(--surface)" stroke="var(--accent)" strokeWidth="2" />)}</svg></Mini>
}
const MINI: Record<StepId, () => ReactNode> = { measure: MiniMeasure, find: MiniFind, act: MiniAct, repeat: MiniRepeat }

function useActiveSection(ids: string[]) {
  const [active, setActive] = useState(ids[0])
  useEffect(() => {
    const seen = new Map<string, boolean>()
    const obs = new IntersectionObserver((es) => {
      es.forEach((e) => seen.set(e.target.id, e.isIntersecting))
      const first = ids.find((i) => seen.get(i))
      if (first) setActive(first)
    }, { rootMargin: '-72px 0px -55% 0px' })
    ids.forEach((i) => { const el = document.getElementById(i); if (el) obs.observe(el) })
    return () => obs.disconnect()
  }, [ids])
  return active
}

export function Guide() {
  const { data, openDialog } = useApp()
  const { hash } = useLocation()
  const ids = TOC.map((t) => t.id)
  const active = useActiveSection(ids)
  const qs = defaultQuestions()
  const p = data?.project
  const cta = (id: StepId): ReactNode => {
    const btn = 'no-print'
    switch (id) {
      case 'measure': return <div className={cx('mt-4 flex flex-wrap gap-2', btn)}><Link to="/assessments" className="inline-flex h-9 items-center gap-1.5 rounded-md bg-accent px-3.5 text-sm font-medium text-accent-fg hover:opacity-90">Open Assessments <ArrowRight size={15} /></Link><Button onClick={() => openDialog('import')}>Import a sample file <ArrowRight size={15} /></Button></div>
      case 'find': return <div className={cx('mt-4', btn)}><Link to="/progress" className="inline-flex h-9 items-center gap-1.5 rounded-md bg-accent px-3.5 text-sm font-medium text-accent-fg hover:opacity-90">See the heatmap <ArrowRight size={15} /></Link></div>
      case 'act': return <div className={cx('mt-4', btn)}><Link to="/actions" className="inline-flex h-9 items-center gap-1.5 rounded-md bg-accent px-3.5 text-sm font-medium text-accent-fg hover:opacity-90">Open Actions <ArrowRight size={15} /></Link></div>
      case 'repeat': return <div className={cx('mt-4', btn)}><Link to="/progress" className="inline-flex h-9 items-center gap-1.5 rounded-md bg-accent px-3.5 text-sm font-medium text-accent-fg hover:opacity-90">See progress over time <ArrowRight size={15} /></Link></div>
    }
  }

  useEffect(() => {
    if (!hash) return
    const el = document.getElementById(hash.slice(1))
    if (el) { el.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); el.focus({ preventScroll: true }) }
  }, [hash])

  const tocLinks = (
    <ol className="space-y-0.5 text-sm">
      {TOC.map((t) => (
        <li key={t.id}><Link to={{ hash: t.id }} aria-current={active === t.id ? 'location' : undefined}
          className={cx('block rounded px-2 py-1', active === t.id ? 'bg-accent-soft font-medium text-accent' : 'text-sub hover:bg-muted hover:text-fg')}>{t.label}</Link></li>
      ))}
    </ol>
  )
  const sec = 'scroll-mt-20 break-inside-avoid focus:outline-none'

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_200px] lg:gap-10">
      <div className="min-w-0 space-y-10">
        <PageHeader title="How ChangeTrack works" subtitle={GUIDE_INTRO}
          actions={<Button className="no-print" onClick={() => window.print()}><Printer size={15} /> Print / save as PDF</Button>} />

        <details className="no-print rounded-lg border border-line bg-surface px-3 py-2 lg:hidden">
          <summary className="cursor-pointer text-sm font-medium"><BookOpen size={14} className="mr-1.5 inline" />On this page</summary>
          <div className="mt-2">{tocLinks}</div>
        </details>

        <nav aria-label="The four steps" className="break-inside-avoid">
          <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {STEPS.map((s, i) => {
              const Icon = STEP_ICON[s.id]
              return (
                <li key={s.id} className="relative">
                  <Link to={{ hash: s.id }} className="flex h-full flex-col rounded-lg border border-line bg-surface p-3 hover:border-accent hover:bg-accent-soft">
                    <span className="flex items-center gap-2 font-medium"><span className="grid h-7 w-7 place-items-center rounded-md bg-accent-soft text-accent"><Icon size={15} /></span>{i + 1}. {s.short}</span>
                    <span className="mt-1 text-sm text-sub">{s.line}</span>
                  </Link>
                  {i < STEPS.length - 1 && <span aria-hidden="true" className="absolute -right-3 top-1/2 hidden -translate-y-1/2 text-sub xl:block"><ArrowRight size={14} /></span>}
                </li>
              )
            })}
          </ol>
          <p className="mt-2 flex items-center gap-1.5 text-xs text-sub"><RefreshCw size={12} aria-hidden="true" /> After step 4, the cycle starts again from step 1.</p>
        </nav>

        {STEPS.map((s, i) => {
          const M = MINI[s.id]
          return (
            <section key={s.id} id={s.id} tabIndex={-1} aria-labelledby={`${s.id}-h`} className={cx(sec, 'grid gap-4 xl:grid-cols-[1fr_auto] xl:items-center')}>
              <div>
                <h2 id={`${s.id}-h`} className="text-xl font-semibold"><span className="mr-2 text-accent">{i + 1}.</span>{s.title}</h2>
                <p className="mt-2 max-w-xl text-[15px]">{s.body}</p>
                {cta(s.id)}
              </div>
              <figure className="flex flex-col gap-1.5"><M /><figcaption className="max-w-xs text-xs text-sub">{s.alt}</figcaption></figure>
            </section>
          )
        })}

        <section id="adkar" tabIndex={-1} aria-labelledby="adkar-h" className={sec}>
          <h2 id="adkar-h" className="text-xl font-semibold">ADKAR in one minute</h2>
          <p className="mt-1 max-w-2xl text-sm text-sub">{ADKAR_INTRO}</p>
          <ol className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
            {DIMENSIONS.map((dim, i) => (
              <li key={dim}><Card className="h-full p-4">
                <h3 className="font-medium"><span className="mr-1.5 text-accent">{DIMENSION_INFO[dim].letter}</span>{DIMENSION_INFO[dim].label}</h3>
                <p className="mt-1 text-sm">{DIMENSION_INFO[dim].definition}</p>
                <p className="mt-2 text-xs text-sub">Example question: “{qs.find((q) => q.id === ADKAR_QUESTION_IDS[i])!.text}”</p>
              </Card></li>
            ))}
          </ol>
          <p className="mt-3 max-w-2xl text-sm">{ADKAR_WHY}</p>
        </section>

        <section id="data" tabIndex={-1} aria-labelledby="data-h" className={sec}>
          <h2 id="data-h" className="text-xl font-semibold">Your data</h2>
          <ul className="mt-2 max-w-2xl list-disc space-y-1.5 pl-5 text-[15px]">
            {DATA_POINTS.map((t) => <li key={t}>{t}</li>)}
          </ul>
          <p className="no-print mt-2 text-sm"><Link to="/settings?tab=workspace" className="font-medium text-accent hover:underline">Back up your data in Settings →</Link></p>
          <div className="no-print"><SampleFiles /></div>
        </section>

        <section id="reading" tabIndex={-1} aria-labelledby="reading-h" className={cx(sec, 'pb-8')}>
          <h2 id="reading-h" className="text-xl font-semibold">How to read results</h2>
          <div className="mt-2 max-w-2xl"><ReadingList warn={p?.warningThreshold ?? 3} target={p?.targetThreshold ?? 4} minGroupSize={p?.minGroupSize ?? 5} /></div>
        </section>
      </div>

      <aside aria-label="On this page" className="no-print hidden lg:block">
        <div className="sticky top-20"><p className="mb-2 px-2 text-xs font-semibold uppercase tracking-wide text-sub">On this page</p>{tocLinks}</div>
      </aside>
    </div>
  )
}
