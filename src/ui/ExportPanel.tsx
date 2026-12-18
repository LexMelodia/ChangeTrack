import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { db, loadProjectData } from '../db/db'
import { DATASETS, buildExport, toCsvDataset, toCsvZip, toJsonExport, toXlsxExport, toXmlExport, type DatasetKey } from '../exchange/export'
import { completed } from '../domain/calc'
import { useData } from './app'
import { Button, Card, Field, Input, Select, TableWrap, td, th, useFeedback } from './kit'
import { download, slug } from './download'

type Fmt = 'xlsx' | 'csv-zip' | 'csv' | 'json' | 'xml'

export function ExportPanel() {
  const cur = useData()
  const { toast } = useFeedback()
  const all = useLiveQuery(async () => (await Promise.all((await db.projects.toArray()).map((p) => loadProjectData(p.id)))).filter((x): x is NonNullable<typeof x> => !!x), []) ?? []
  const [scopeP, setScopeP] = useState<'current' | 'all'>('current')
  const [team, setTeam] = useState('')
  const [mid, setMid] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [sets, setSets] = useState<DatasetKey[]>(['adkarResults', 'teamResults', 'historical', 'adoption', 'actions', 'configuration'])
  const [format, setFormat] = useState<Fmt>('xlsx')
  const [single, setSingle] = useState<DatasetKey>('teamResults')
  const [includeSuppressed, setIncludeSuppressed] = useState(false)
  const [busy, setBusy] = useState(false)
  const raw = sets.includes('rawResponses')
  const chosen: DatasetKey[] = format === 'csv' ? [single] : sets
  const bundle = all.length ? buildExport(all, { projectIds: scopeP === 'all' ? [] : [cur.project.id], teamId: scopeP === 'current' ? team || null : null, measurementId: scopeP === 'current' ? mid || null : null, from, to }, { datasets: chosen, includeSuppressed }) : null
  const toggle = (k: DatasetKey) => setSets(sets.includes(k) ? sets.filter((x) => x !== k) : [...sets, k])

  const run = async () => {
    if (!bundle || !chosen.length) return
    setBusy(true)
    try {
      const base = `changetrack-${scopeP === 'all' ? 'all-projects' : slug(cur.project.name)}`
      if (format === 'xlsx') download(`${base}.xlsx`, await toXlsxExport(bundle), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      else if (format === 'csv-zip') download(`${base}-csv.zip`, toCsvZip(bundle), 'application/zip')
      else if (format === 'csv') download(`${base}-${single}.csv`, toCsvDataset(bundle, single), 'text/csv')
      else if (format === 'json') download(`${base}.json`, toJsonExport(bundle), 'application/json')
      else download(`${base}.xml`, toXmlExport(bundle), 'application/xml')
      toast('Export downloaded.')
    } finally { setBusy(false) }
  }
  return (
    <div className="space-y-4">
      <Card className="p-4"><h2 className="mb-3 text-lg font-semibold">1. Scope</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Projects"><Select value={scopeP} onChange={(e) => setScopeP(e.target.value as 'current' | 'all')}><option value="current">{cur.project.name}</option><option value="all">All projects</option></Select></Field>
          <Field label="Team"><Select disabled={scopeP === 'all'} value={team} onChange={(e) => setTeam(e.target.value)}><option value="">All teams</option>{cur.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
          <Field label="Measurement"><Select disabled={scopeP === 'all'} value={mid} onChange={(e) => setMid(e.target.value)}><option value="">All measurements</option>{completed(cur).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
          <Field label="From date"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="To date"><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        </div></Card>
      <Card className="p-4"><h2 className="mb-3 text-lg font-semibold">2. Data</h2>
        <div className="grid gap-1 sm:grid-cols-2">{(Object.keys(DATASETS) as DatasetKey[]).map((k) => (
          <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={format === 'csv' ? single === k : sets.includes(k)} onChange={() => (format === 'csv' ? setSingle(k) : toggle(k))} />{DATASETS[k]}{k === 'rawResponses' && <span className="text-xs text-warn">(off by default)</span>}</label>))}</div>
        {raw && format !== 'csv' && <p role="alert" className="mt-2 rounded-md bg-warn-soft px-3 py-2 text-sm text-warn">Raw responses are pseudonymous but can still identify people in small teams. Share them only with people who are allowed to see individual answers.</p>}
        <label className="mt-3 flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={includeSuppressed} onChange={(e) => setIncludeSuppressed(e.target.checked)} /><span>Include small groups below the minimum group size ({cur.project.minGroupSize}). <span className="text-sub">Off by default to reduce the risk of identifying individuals.</span></span></label></Card>
      <Card className="p-4"><h2 className="mb-3 text-lg font-semibold">3. Format and preview</h2>
        <div className="max-w-sm"><Field label="File format"><Select value={format} onChange={(e) => setFormat(e.target.value as Fmt)}><option value="xlsx">Excel workbook (.xlsx), one sheet per dataset</option><option value="csv-zip">CSV files in a ZIP, plus metadata</option><option value="csv">Single CSV (one dataset)</option><option value="json">JSON</option><option value="xml">XML</option></Select></Field></div>
        {bundle && <div className="mt-3"><TableWrap><table className="w-full"><thead><tr><th className={th}>Dataset</th><th className={th}>Rows</th></tr></thead><tbody>{bundle.datasets.map((ds) => <tr key={ds.key}><td className={td}>{ds.name}</td><td className={td}>{ds.rows.length}</td></tr>)}{!bundle.datasets.length && <tr><td className={td} colSpan={2}>Select at least one dataset.</td></tr>}</tbody></table></TableWrap>
          <p className="mt-2 text-xs text-sub">Included in every file: schema version, export time, filters, questionnaire versions, units, valid counts and calculation method. Missing values stay empty. {bundle.suppressedOmitted > 0 ? `${bundle.suppressedOmitted} small-group results are omitted.` : ''}</p></div>}
        <div className="mt-4"><Button variant="primary" disabled={busy || !bundle || !chosen.length} onClick={run}>{busy ? 'Preparing…' : 'Download export'}</Button></div></Card>
    </div>
  )
}
