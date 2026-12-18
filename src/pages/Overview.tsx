import { ArrowRight, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { adoption, completed, compatibleMeasurements, fmt, fmtDelta, hasSuppressedTeams, isOverdue, openActions, participation, pct, projectResult, teamFindings } from '../domain/calc'
import { SUGGESTIONS } from '../domain/defaults'
import { DIMENSIONS, DIMENSION_INFO, PROJECT_KINDS } from '../domain/types'
import { useApp, useData } from '../ui/app'
import { Badge, Button, Card, Empty, PageHeader } from '../ui/kit'
import { HowToRead } from '../ui/HowToRead'
import { BandBadge, DeltaText, ISO, TextLink, actionLink, dimLabel, evidenceLink, plural } from '../ui/shared'

export function Overview() {
  const d = useData()
  const { openDialog } = useApp()
  const nav = useNavigate()
  const ms = completed(d)
  const latest = ms[ms.length - 1]
  const base = ms.length > 1 ? ms[0] : null
  const comparable = !!(latest && base && compatibleMeasurements(d, latest, base))
  const findings = latest ? teamFindings(d, latest, base) : []
  const top = findings[0]
  const pr = latest ? projectResult(d, latest) : null
  const prBase = base && comparable ? projectResult(d, base) : null
  const part = latest ? participation(d, latest) : null
  const metric = d.metrics.find((m) => m.kind === 'ratio')
  const ad = latest && metric ? adoption(d, latest, metric.id) : null
  const adBase = base && metric ? adoption(d, base, metric.id) : null
  const open = openActions(d)
  const overdue = open.filter((a) => isOverdue(a)).length
  const comments = top && latest ? d.responses.filter((r) => r.measurementId === latest.id && r.teamId === top.team.id && r.comment.trim()).slice(0, 3).map((r) => r.comment) : []
  const events = [
    ...d.measurements.filter((m) => m.status === 'completed').map((m) => ({ when: m.date, text: `Assessment completed: ${m.name}` })),
    ...d.actions.map((a) => ({ when: a.createdAt.slice(0, 10), text: `Action created: ${a.title}` })),
    ...d.actions.filter((a) => a.completedAt).map((a) => ({ when: a.completedAt!, text: `Action completed: ${a.title}` })),
    ...d.batches.filter((b) => b.status === 'applied').map((b) => ({ when: b.createdAt.slice(0, 10), text: `Data imported from ${b.fileName}` })),
  ].sort((a, b) => b.when.localeCompare(a.when)).slice(0, 6)
  const suggestion = top ? SUGGESTIONS.find((s) => s.dimension === top.barrier.dimension)! : null
  const warn = d.project.warningThreshold
  const [hint, setHint] = useState(() => localStorage.getItem('changetrack.guideHint') !== '1')
  const dismissHint = () => { localStorage.setItem('changetrack.guideHint', '1'); setHint(false) }

  return (
    <div className="space-y-6">
      <PageHeader title={d.project.name}
        subtitle={d.project.goal}
        actions={<><HowToRead /><Button variant="primary" onClick={() => openDialog('newAssessment')}><Plus size={16} /> New assessment</Button></>} />
      <p className="-mt-3 text-sm text-sub">
        {PROJECT_KINDS[d.project.kind]} · {d.teams.filter((t) => !t.archived).map((t) => t.name).join(', ')} · {latest && <>Current assessment: <strong className="text-fg">{latest.name}</strong> ({ISO(latest.date)}) · </>}<button type="button" onClick={() => openDialog('import')} className="font-medium text-accent hover:underline">Import data from Excel, CSV, JSON or XML</button>
      </p>

      {hint && (
        <div className="-mt-2 flex items-center gap-2 text-sm text-sub">
          <span>New here? <Link to="/guide" className="font-medium text-accent hover:underline">See how ChangeTrack works →</Link></span>
          <button type="button" onClick={dismissHint} aria-label="Dismiss this hint" className="grid h-7 w-7 place-items-center rounded hover:bg-muted"><X size={14} /></button>
        </div>
      )}

      {!latest ? (
        <Empty title="No completed assessment yet" action={<Button variant="primary" onClick={() => openDialog('newAssessment')}>Start your first assessment</Button>}>
          Complete a questionnaire, enter team scores or import data, then mark the assessment as completed to see findings here.
          {' '}Enter responses here or import them from a file (Excel, CSV, JSON, XML). ChangeTrack does not send survey links.
        </Empty>
      ) : (
        <Card className={`p-5 ${top ? 'border-l-4 border-l-accent' : ''}`} aria-label="Key finding">
          {top ? (
            <>
              <p className="text-xs font-semibold uppercase tracking-wide text-accent">Key finding · {latest.name}</p>
              <h2 className="mt-1 text-xl font-semibold">{top.team.name} may be held back at {dimLabel(top.barrier.dimension)}</h2>
              <p className="mt-2 max-w-3xl text-[15px]">
                <strong>Evidence:</strong> {dimLabel(top.barrier.dimension)} in {top.team.name} scores <strong>{fmt(top.barrier.score)}</strong> (scale 1–5, warning level ≤ {fmt(warn)}, target ≥ {fmt(d.project.targetThreshold)})
                {top.result.dims[top.barrier.dimension].n != null ? ` from ${top.result.dims[top.barrier.dimension].n} valid respondents` : ' (respondent count not recorded)'}.
                {top.barrier.dimension !== 'awareness' && <> Earlier dimensions are {DIMENSIONS.slice(0, DIMENSIONS.indexOf(top.barrier.dimension)).map((x) => `${DIMENSION_INFO[x].label} ${fmt(top.result.dims[x].score)}`).join(', ')}.</>}
                {top.deltaComparable && top.baselineScore != null && <> Since baseline it changed by <strong>{fmtDelta(top.barrier.score - top.baselineScore)}</strong> points.</>}
                {top.barrier.provisional && <> <Badge tone="warn">Provisional: an earlier dimension has no score</Badge></>}
              </p>
              {comments.length > 0 && (
                <div className="mt-3 max-w-3xl rounded-md bg-muted px-3 py-2 text-sm"><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-sub">Recorded comments from {top.team.name}{d.project.isDemo ? ' (fictional)' : ''}</p>
                  <ul className="list-disc space-y-0.5 pl-5">{comments.map((c, i) => <li key={i}>{c}</li>)}</ul></div>)}
              <p className="mt-3 max-w-3xl text-sm"><strong>Suggested next step:</strong> {suggestion!.title}.</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button variant="primary" onClick={() => nav(evidenceLink(top))}>Inspect evidence <ArrowRight size={15} /></Button>
                <Button onClick={() => nav(actionLink(top.team.id, top.barrier.dimension))}>Plan an action</Button>
              </div>
              {findings.length > 1 && <p className="mt-3 text-sm text-sub">Also flagged: {findings.slice(1).map((f) => `${f.team.name} (${dimLabel(f.barrier.dimension)} ${fmt(f.barrier.score)})`).join(', ')}.</p>}
            </>
          ) : (
            <>
              <p className="text-xs font-semibold uppercase tracking-wide text-sub">Key finding · {latest.name}</p>
              <h2 className="mt-1 text-xl font-semibold">No team is at or below the warning level</h2>
              <p className="mt-2 max-w-3xl text-sm text-sub">No team has a dimension score at or below {fmt(warn)}{hasSuppressedTeams(d, latest) ? ', though some small groups are hidden' : ''}.</p>
              <div className="mt-3"><TextLink to="/progress">Review team results</TextLink></div>
            </>
          )}
        </Card>
      )}

      {latest && pr && part && (
        <section aria-label="Key figures" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Card className="p-4"><p className="text-sm text-sub">Assessment score</p><p className="mt-1 text-3xl font-semibold">{fmt(pr.overall)}<span className="text-base font-normal text-sub"> / 5</span></p>
            <p className="mt-1 text-xs text-sub">{prBase ? <>vs baseline <DeltaText delta={pr.overall != null && prBase.overall != null ? pr.overall - prBase.overall : null} /></> : base && !comparable ? 'Baseline uses a different questionnaire' : 'No baseline yet'}</p></Card>
          <Card className="p-4"><p className="text-sm text-sub">Participation</p><p className="mt-1 text-3xl font-semibold">{pct(part.rate)}</p>
            <p className="mt-1 text-xs text-sub">{part.eligible ? `${part.responded} of ${part.eligible} eligible people` : 'Respondent counts not recorded'}{part.unknownTeams ? ` · ${plural(part.unknownTeams, 'team')} unknown` : ''}</p></Card>
          <Card className="p-4"><p className="text-sm text-sub">Actual adoption{metric ? `: ${metric.name}` : ''}</p><p className="mt-1 text-3xl font-semibold">{ad && metric?.kind === 'ratio' ? pct(ad.value) : 'N/A'}</p>
            <p className="mt-1 text-xs text-sub">{ad?.denominator ? `${ad.numerator} of ${ad.denominator} · observed, separate from the survey` : 'No observation recorded'}{adBase?.value != null && ad?.value != null ? ` · baseline ${pct(adBase.value)}` : ''}</p></Card>
          <Card className="p-4"><p className="text-sm text-sub">Open actions</p><p className="mt-1 text-3xl font-semibold">{open.length}</p>
            <p className="mt-1 text-xs text-sub">{overdue ? <span className="text-bad">{overdue} overdue</span> : 'None overdue'} · <Link className="text-accent hover:underline" to="/actions">view</Link></p></Card>
        </section>
      )}

      {latest && pr && (
        <section aria-label="ADKAR profile">
          <h2 className="text-lg font-semibold">ADKAR profile</h2>
          <p className="mb-2 text-sm text-sub">Awareness → Desire → Knowledge → Ability → Reinforcement: the five stages people go through in a change.</p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {DIMENSIONS.map((dim) => {
              const s = pr.scores[dim]
              const b = prBase?.scores[dim] ?? null
              return (
                <Card key={dim} className="p-4">
                  <div><h3 className="font-medium">{DIMENSION_INFO[dim].label}</h3><div className="mt-1"><BandBadge score={s} project={d.project} /></div></div>
                  <p className="mt-2 text-2xl font-semibold">{fmt(s)}</p>
                  <p className="text-xs text-sub">{prBase ? <>Baseline {fmt(b)} · <DeltaText delta={s != null && b != null ? s - b : null} /></> : 'No comparable baseline'}</p>
                  <p className="mt-2 text-sm text-sub">{DIMENSION_INFO[dim].definition}</p>
                  {pr.dims[dim].suppressedTeams > 0 && <p className="mt-1 text-xs text-sub">{plural(pr.dims[dim].suppressedTeams, 'small group')} excluded.</p>}
                </Card>
              )
            })}
          </div>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4"><h2 className="mb-2 text-lg font-semibold">Open actions</h2>
          {open.length === 0 ? <p className="text-sm text-sub">No open actions. <TextLink to="/actions?new=1">Plan one</TextLink></p> : (
            <ul className="divide-y divide-line">{open.slice(0, 5).map((a) => (
              <li key={a.id} className="flex items-start justify-between gap-3 py-2 text-sm"><div><p className="font-medium">{a.title}</p><p className="text-xs text-sub">{d.teams.find((t) => t.id === a.teamId)?.name ?? 'All teams'} · {dimLabel(a.dimension)} · due {ISO(a.dueDate)}</p></div>
                {isOverdue(a) ? <Badge tone="bad">Overdue</Badge> : <Badge>{a.status === 'planned' ? 'Planned' : 'In progress'}</Badge>}</li>))}</ul>)}
        </Card>
        <Card className="p-4"><h2 className="mb-2 text-lg font-semibold">Recent activity</h2>
          {events.length === 0 ? <p className="text-sm text-sub">Nothing yet.</p> : <ul className="divide-y divide-line">{events.map((e, i) => <li key={i} className="flex justify-between gap-3 py-2 text-sm"><span>{e.text}</span><span className="shrink-0 text-xs text-sub">{ISO(e.when)}</span></li>)}</ul>}
        </Card>
      </div>
    </div>
  )
}
