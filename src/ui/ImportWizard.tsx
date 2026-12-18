import { useLiveQuery } from 'dexie-react-hooks'
import { FileUp } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { db } from '../db/db'
import { commitImport, undoBatch } from '../exchange/commit'
import { DIMENSIONS, newId, nowIso, type ImportBatch, type Measurement } from '../domain/types'
import { today } from '../domain/calc'
import { ImportError, fieldsFor, suggestMapping, type RecordType } from '../exchange/model'
import { parseFile, type ParsedFile } from '../exchange/parse'
import { csvIssueReport, validateImport } from '../exchange/validate'
import { useApp } from './app'
import { Badge, Button, Dialog, Field, Input, Select, TableWrap, td, th, useFeedback } from './kit'
import { download, readBytes } from './download'
import { SampleFiles } from './SampleFiles'

type Step = 'file' | 'setup' | 'preview' | 'done'

export function ImportWizard() {
  const { dialog, closeDialog, data } = useApp()
  if (dialog.name !== 'import' || !data) return null
  return <Wizard key="w" onClose={closeDialog} />
}

function Wizard({ onClose }: { onClose: () => void }) {
  const { data: d } = useApp()
  const data = d!
  const nav = useNavigate()
  const { toast } = useFeedback()
  const saved = useLiveQuery(() => db.mappings.toArray(), []) ?? []
  const [step, setStep] = useState<Step>('file')
  const [file, setFile] = useState<ParsedFile | null>(null)
  const [error, setError] = useState('')
  const [tableName, setTableName] = useState('')
  const [rt, setRt] = useState<RecordType>('responses')
  const [target, setTarget] = useState('new')
  const [newName, setNewName] = useState('Imported assessment')
  const [newDate, setNewDate] = useState(today())
  const [mapping, setMapping] = useState<Record<string, string>>({})
  const [replace, setReplace] = useState(false)
  const [mapName, setMapName] = useState('')
  const [batch, setBatch] = useState<ImportBatch | null>(null)
  const [busy, setBusy] = useState(false)
  const [drag, setDrag] = useState(false)

  const latest = data.versions[data.versions.length - 1]
  const teams = data.teams.filter((t) => !t.archived)
  const measurement: Measurement = useMemo(() => {
    const ex = data.measurements.find((m) => m.id === target)
    if (ex) return ex
    return { id: newId('msr'), projectId: data.project.id, name: newName || 'Imported assessment', date: newDate, status: 'draft', questionnaireVersionId: latest.id, teamIds: teams.map((t) => t.id), createdAt: nowIso(), updatedAt: nowIso() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, newName, newDate, data.measurements.length])
  const isNew = !data.measurements.some((m) => m.id === target)
  const version = data.versions.find((v) => v.id === measurement.questionnaireVersionId) ?? latest
  const table = file?.tables.find((t) => t.name === tableName)
  const fields = fieldsFor(rt, version)

  const chooseTable = (f: ParsedFile, name: string, type?: RecordType) => {
    const t = f.tables.find((x) => x.name === name)!
    const guess: RecordType = type ?? (f.meta.recordType === 'aggregate' || name === 'Team Results' ? 'aggregate' : f.meta.recordType === 'responses' || name === 'Responses' ? 'responses' : t.headers.includes('respondent') ? 'responses' : t.headers.some((h) => (DIMENSIONS as readonly string[]).includes(h.toLowerCase())) ? 'aggregate' : 'responses')
    setTableName(name); setRt(guess)
    setMapping(suggestMapping(t.headers, fieldsFor(guess, version)))
  }
  const onFile = async (f: File | undefined) => {
    if (!f) return
    setError('')
    try {
      const parsed = await parseFile(f.name, await readBytes(f))
      setFile(parsed)
      const preferred = parsed.tables.find((t) => t.name === 'Responses' || t.name === 'Team Results') ?? parsed.tables.find((t) => t.name === 'Examples') ?? parsed.tables[0]
      chooseTable(parsed, preferred.name)
      const metaM = data.measurements.find((m) => m.id === parsed.meta.measurementId)
      setTarget(metaM ? metaM.id : data.measurements.find((m) => m.status === 'draft')?.id ?? 'new')
      setStep('setup')
    } catch (e) { setError(e instanceof ImportError ? e.message : 'The file could not be read.') }
  }
  useEffect(() => { if (table) setMapping((m) => (Object.keys(m).length ? suggestMapping(table.headers, fields) : m)) // refresh when version/type changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rt, version.id])

  const validation = useMemo(() => (table && file ? validateImport({ data, version, measurement, recordType: rt, table, mapping, meta: file.meta, replaceOverlaps: replace }) : null), [data, version, measurement, rt, table, mapping, file, replace])
  const errors = validation?.issues.filter((i) => i.severity === 'error') ?? []
  const accepted = (validation?.responses.length ?? 0) + (validation?.aggregates.length ?? 0)

  const run = async () => {
    if (!validation || !file) return
    setBusy(true)
    try {
      const b = await commitImport({ projectId: data.project.id, measurement, newMeasurement: isNew, fileName: file.fileName, format: file.format, recordType: rt, validation, replaceOverlaps: replace })
      if (mapName.trim()) await db.mappings.put({ id: newId('map'), name: mapName.trim(), recordType: rt, map: mapping, createdAt: nowIso() })
      setBatch(b); setStep('done')
    } catch (e) { toast(`Import failed: ${(e as Error).message}. Nothing was saved.`) } finally { setBusy(false) }
  }
  const undo = async () => {
    try { await undoBatch(batch!.id); toast('Import undone.'); onClose() } catch (e) { toast((e as Error).message) }
  }
  const fieldOptions = fields.map((f) => <option key={f.id} value={f.id}>{f.id === f.label.toLowerCase() || f.id.startsWith('q_') ? f.id : `${f.label} (${f.id})`}</option>)

  return (
    <Dialog open onClose={onClose} wide title="Import data" description={step === 'file' ? 'Step 1 of 3 · Choose a file' : step === 'setup' ? 'Step 2 of 3 · Check where the data goes and how columns match' : step === 'preview' ? 'Step 3 of 3 · Review before anything is saved' : 'Finished'}
      footer={
        step === 'setup' ? <><Button onClick={() => setStep('file')}>Back</Button><Button variant="primary" disabled={!validation} onClick={() => setStep('preview')}>Review import</Button></>
        : step === 'preview' ? <><Button onClick={() => setStep('setup')}>Back</Button><Button onClick={onClose}>Cancel import</Button>
          <Button variant="primary" disabled={busy || accepted === 0 || !!validation?.fatal} onClick={run}>{errors.length && accepted ? `Import ${accepted} valid ${accepted === 1 ? 'record' : 'records'} only` : `Import ${accepted} ${accepted === 1 ? 'record' : 'records'}`}</Button></>
        : step === 'done' ? <><Button onClick={undo}>Undo this import</Button><Button variant="primary" onClick={() => { onClose(); nav(`/assessments/${batch!.measurementId}`) }}>Open assessment</Button></>
        : <Button onClick={onClose}>Cancel</Button>}>
      {step === 'file' && (
        <div>
          <label onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); onFile(e.dataTransfer.files[0]) }}
            className={`flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed px-6 py-10 text-center ${drag ? 'border-accent bg-accent-soft' : 'border-line'}`}>
            <FileUp className="text-accent" />
            <span className="font-medium">Drop a file here or click to browse</span>
            <span className="text-sm text-sub">.xlsx, .csv, .json or .xml — up to 10 MB. The file is read in your browser and is not uploaded or kept.</span>
            <input type="file" accept=".xlsx,.csv,.json,.xml" className="sr-only" aria-label="Choose file to import" onChange={(e) => onFile(e.target.files?.[0])} />
          </label>
          {error && <p role="alert" className="mt-3 rounded-md bg-bad-soft px-3 py-2 text-sm text-bad">{error}</p>}
          <p className="mt-3 text-sm text-sub">No template yet? Close this and choose <strong>Download a template</strong> first.</p>
          <SampleFiles />
        </div>
      )}
      {step === 'setup' && file && table && (
        <div className="space-y-4">
          <p className="text-sm text-sub">File: <strong>{file.fileName}</strong></p>
          <div className="grid gap-3 sm:grid-cols-2">
            {file.tables.length > 1 && <Field label="Sheet"><Select value={tableName} onChange={(e) => chooseTable(file, e.target.value)}>{file.tables.map((t) => <option key={t.name} value={t.name}>{t.name} ({t.rows.length} rows)</option>)}</Select></Field>}
            <Field label="Record type"><Select value={rt} onChange={(e) => setRt(e.target.value as RecordType)}><option value="responses">Individual responses</option><option value="aggregate">Team scores (aggregated)</option></Select></Field>
            <Field label="Import into"><Select value={target} onChange={(e) => setTarget(e.target.value)}>{data.measurements.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.status})</option>)}<option value="new">A new assessment…</option></Select></Field>
            {isNew && <><Field label="New assessment name"><Input value={newName} onChange={(e) => setNewName(e.target.value)} /></Field><Field label="Date"><Input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} /></Field></>}
          </div>
          <div>
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">Column mapping</h3>
              {saved.filter((s) => s.recordType === rt).length > 0 && <Select aria-label="Apply a saved mapping" className="w-56" value="" onChange={(e) => { const s = saved.find((x) => x.id === e.target.value); if (s) setMapping(Object.fromEntries(table.headers.map((h) => [h, s.map[h] ?? '']))) }}><option value="">Apply saved mapping…</option>{saved.filter((s) => s.recordType === rt).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}
            </div>
            <TableWrap><table className="w-full"><thead><tr><th className={th}>Column in file</th><th className={th}>Example</th><th className={th}>Maps to</th></tr></thead>
              <tbody>{table.headers.map((h) => (
                <tr key={h}><td className={td}>{h}</td><td className={`${td} max-w-40 truncate text-sub`}>{String(table.rows.find((r) => r[h] != null && r[h] !== '')?.[h] ?? '')}</td>
                  <td className={td}><Select aria-label={`Map column ${h}`} value={mapping[h] ?? ''} onChange={(e) => setMapping({ ...mapping, [h]: e.target.value })}><option value="">Ignore this column</option>{fieldOptions}</Select></td></tr>))}</tbody></table></TableWrap>
          </div>
          <Field label="Save this mapping for later (optional)"><Input value={mapName} onChange={(e) => setMapName(e.target.value)} placeholder="e.g. Survey tool export" /></Field>
        </div>
      )}
      {step === 'preview' && validation && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2"><Badge tone="good">{accepted} valid</Badge><Badge tone={errors.length ? 'bad' : 'neutral'}>{validation.rejectedRows} rejected</Badge><Badge tone="warn">{validation.issues.length - errors.length} warnings</Badge></div>
          {validation.overlaps.length > 0 && (
            <label className="flex items-start gap-2 rounded-md bg-warn-soft px-3 py-2 text-sm text-warn"><input type="checkbox" className="mt-1" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
              <span>These teams already have results in this assessment: {validation.overlaps.join(', ')}. Tick to replace them explicitly; otherwise those rows are rejected.</span></label>)}
          {validation.issues.length > 0 && (
            <div><div className="mb-1 flex items-center justify-between"><h3 className="text-sm font-semibold">Issues</h3><Button small onClick={() => download('import-issues.csv', csvIssueReport(validation.issues), 'text/csv')}>Download error report</Button></div>
              <TableWrap><div className="max-h-56 overflow-y-auto"><table className="w-full"><thead><tr><th className={th}>Row</th><th className={th}>Field</th><th className={th}>Problem</th></tr></thead>
                <tbody>{validation.issues.slice(0, 200).map((i, n) => <tr key={n}><td className={td}>{i.row || 'File'}</td><td className={td}>{i.field}</td><td className={td}><span className={i.severity === 'error' ? 'text-bad' : 'text-warn'}>{i.severity === 'error' ? 'Error: ' : 'Warning: '}</span>{i.reason}</td></tr>)}</tbody></table></div></TableWrap></div>)}
          {accepted > 0 && (
            <div><h3 className="mb-1 text-sm font-semibold">Preview of valid records</h3>
              <TableWrap><table className="w-full"><thead><tr><th className={th}>Row</th><th className={th}>Team</th><th className={th}>{rt === 'responses' ? 'Respondent' : 'Respondents'}</th><th className={th}>{rt === 'responses' ? 'Answers filled' : 'Scores filled'}</th></tr></thead>
                <tbody>{rt === 'responses' ? validation.responses.slice(0, 5).map((r) => <tr key={r.row}><td className={td}>{r.row}</td><td className={td}>{r.team.name}</td><td className={td}>{r.respondent}</td><td className={td}>{Object.values(r.answers).filter((x) => x !== null).length}/{Object.keys(r.answers).length}</td></tr>)
                  : validation.aggregates.slice(0, 5).map((r) => <tr key={r.row}><td className={td}>{r.row}</td><td className={td}>{r.team.name}</td><td className={td}>{r.counts.awareness ?? 'unknown'}</td><td className={td}>{Object.values(r.scores).filter((x) => x !== null).length}/5</td></tr>)}</tbody></table></TableWrap></div>)}
          <p className="text-sm text-sub">{isNew ? `A new draft assessment "${measurement.name}" will be created. ` : ''}Nothing is saved until you press the import button. You can undo an import later if the records have not been edited.</p>
        </div>
      )}
      {step === 'done' && batch && <p className="text-sm">Imported <strong>{batch.created.length}</strong> records{batch.rejected ? ` (${batch.rejected} rows skipped)` : ''} into <strong>{measurement.name}</strong>. You can undo this import now or later from Assessments → Import history.</p>}
    </Dialog>
  )
}
