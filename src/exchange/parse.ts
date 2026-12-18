import { XMLParser } from 'fast-xml-parser'
import Papa from 'papaparse'
import { DIMENSIONS } from '../domain/types'
import { ImportError, LIMITS, type FileMeta, type Format } from './model'
import { unsafeCell } from './util'

export interface RawTable { name: string; headers: string[]; rows: Record<string, unknown>[] }
export interface ParsedFile { format: Format; fileName: string; meta: FileMeta; tables: RawTable[] }

export const formatOf = (name: string): Format => {
  const ext = name.toLowerCase().split('.').pop()
  if (ext === 'xlsx' || ext === 'csv' || ext === 'json' || ext === 'xml') return ext
  throw new ImportError(`Unsupported file type ".${ext}". Use .xlsx, .csv, .json or .xml.`)
}

const decode = (bytes: Uint8Array) => new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '')

export async function parseFile(fileName: string, bytes: Uint8Array): Promise<ParsedFile> {
  if (bytes.byteLength > LIMITS.maxBytes) throw new ImportError(`File is larger than ${LIMITS.maxBytes / 1024 / 1024} MB. Split it into smaller files.`)
  const format = formatOf(fileName)
  let parsed: Omit<ParsedFile, 'format' | 'fileName'>
  switch (format) {
    case 'csv': parsed = parseCsv(decode(bytes)); break
    case 'json': parsed = parseJson(decode(bytes)); break
    case 'xml': parsed = parseXml(decode(bytes)); break
    case 'xlsx': parsed = await parseXlsx(bytes); break
  }
  for (const t of parsed.tables) {
    if (t.rows.length > LIMITS.maxRecords) throw new ImportError(`"${t.name}" has more than ${LIMITS.maxRecords} records. Split the file.`)
    if (t.headers.length > LIMITS.maxColumns) throw new ImportError(`"${t.name}" has more than ${LIMITS.maxColumns} columns.`)
  }
  if (!parsed.tables.length) throw new ImportError('No data table was found in this file.')
  return { format, fileName, ...parsed }
}

function parseCsv(text: string) {
  if (!text.trim()) throw new ImportError('The file is empty.')
  const res = Papa.parse<string[]>(text, { skipEmptyLines: 'greedy' })
  const fatal = res.errors.find((e) => e.type === 'Delimiter' ? false : e.code !== 'TooFewFields' && e.code !== 'TooManyFields')
  if (fatal) throw new ImportError(`The CSV file is malformed (row ${(fatal.row ?? 0) + 1}): ${fatal.message}.`)
  const [head, ...body] = res.data
  if (!head || head.length < 2) throw new ImportError('The CSV file needs a header row with at least two columns.')
  const headers = head.map((h) => String(h).trim())
  const dup = headers.find((h, i) => headers.indexOf(h) !== i)
  if (dup) throw new ImportError(`Duplicate column header "${dup}".`)
  const rows = body.map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i] === undefined ? null : unsafeCell(String(r[i]))])))
  return { meta: {}, tables: [{ name: 'CSV', headers, rows }] }
}

const metaFrom = (o: Record<string, unknown>): FileMeta => {
  const proj = (o.project ?? {}) as Record<string, unknown>
  const q = (o.questionnaire ?? {}) as Record<string, unknown>
  const m = (o.measurement ?? {}) as Record<string, unknown>
  const s = (v: unknown) => (v == null || v === '' ? undefined : String(v))
  return {
    schema: s(o.schema), schemaVersion: o.schemaVersion != null ? Number(o.schemaVersion) : undefined, recordType: s(o.recordType),
    projectId: s(o.projectId ?? proj.id ?? proj['@_id']), questionnaireVersionId: s(o.questionnaireVersionId ?? q.versionId ?? q['@_versionId']),
    measurementId: s(o.measurementId ?? m.id ?? m['@_id']), measurementDate: s(o.measurementDate ?? m.date ?? m['@_date']),
  }
}

function flatten(rec: unknown, index: number): Record<string, unknown> {
  if (!rec || typeof rec !== 'object' || Array.isArray(rec)) throw new ImportError(`Record ${index + 1} is not an object. Records must be flat objects or follow the documented template structure.`)
  const r = rec as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(r)) {
    if ((k === 'answers' || k === 'scores') && v && typeof v === 'object' && !Array.isArray(v)) Object.assign(out, v)
    else if (v !== null && typeof v === 'object') throw new ImportError(`Record ${index + 1}: field "${k}" has an unsupported nested structure. Use the ChangeTrack template layout or flat records.`)
    else out[k] = v
  }
  return out
}

function tableFromRecords(records: unknown[], name: string): RawTable {
  const rows = records.map(flatten)
  const headers: string[] = []
  for (const r of rows) for (const k of Object.keys(r)) if (!headers.includes(k)) headers.push(k)
  return { name, headers, rows }
}

function parseJson(text: string) {
  let data: unknown
  try { data = JSON.parse(text) } catch (e) { throw new ImportError(`The JSON file is malformed: ${(e as Error).message}`) }
  if (Array.isArray(data)) return { meta: {}, tables: [tableFromRecords(data, 'JSON records')] }
  if (!data || typeof data !== 'object') throw new ImportError('The JSON file must contain an object with a "records" array, or an array of flat records.')
  const o = data as Record<string, unknown>
  if (!Array.isArray(o.records)) throw new ImportError('The JSON file has no "records" array. Use the ChangeTrack template structure or an array of flat records.')
  return { meta: metaFrom(o), tables: [tableFromRecords(o.records, 'JSON records')] }
}

export function parseXml(text: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new ImportError('The XML file contains a DOCTYPE or entity declaration, which is not allowed for safety reasons.')
  const parser = new XMLParser({
    ignoreAttributes: false, attributeNamePrefix: '@_', parseTagValue: false, parseAttributeValue: false, trimValues: true,
    processEntities: true, htmlEntities: false, ignoreDeclaration: true,
    isArray: (name) => ['record', 'answer', 'score', 'team', 'question', 'line'].includes(name),
  })
  let doc: Record<string, unknown>
  try { doc = parser.parse(text) } catch (e) { throw new ImportError(`The XML file is malformed: ${(e as Error).message}`) }
  const root = doc.changetrack as Record<string, unknown> | undefined
  if (!root || typeof root !== 'object') throw new ImportError('The XML root element must be <changetrack>. Use a ChangeTrack XML template.')
  const container = root.records as Record<string, unknown> | string | undefined
  const recs = (container && typeof container === 'object' ? (container.record as Record<string, unknown>[]) : []) ?? []
  const text_ = (v: unknown) => (v && typeof v === 'object' ? String((v as Record<string, unknown>)['#text'] ?? '') : v == null ? '' : String(v))
  const records = recs.map((r) => {
    if (typeof r !== 'object' || r === null) throw new ImportError('Each <record> must contain attributes or child elements.')
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(r)) {
      if (k.startsWith('@_')) out[k.slice(2)] = v
      else if (k === 'answer') for (const a of v as Record<string, unknown>[]) out[String(a['@_question'])] = text_(a)
      else if (k === 'score') for (const s of v as Record<string, unknown>[]) out[String(s['@_dimension'])] = text_(s)
      else out[k] = text_(v)
    }
    for (const d of DIMENSIONS) if (r && !(d in out) && 'score' in r) out[d] = null
    return out
  })
  const m = metaFrom({
    schema: root['@_schema'], schemaVersion: root['@_schemaVersion'], recordType: root['@_recordType'],
    project: root.project, questionnaire: root.questionnaire, measurement: root.measurement,
  })
  return { meta: m, tables: [tableFromRecords(records, 'XML records')] }
}

type Cell = unknown
function cellValue(v: Cell): unknown {
  if (v == null) return null
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>
    if ('formula' in o || 'sharedFormula' in o) return { __formula: true }
    if (Array.isArray(o.richText)) return (o.richText as { text: string }[]).map((t) => t.text).join('')
    if ('text' in o) return String(o.text)
    if ('error' in o) return null
    return null
  }
  return typeof v === 'string' ? unsafeCell(v) : v
}

async function parseXlsx(bytes: Uint8Array) {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  try { await wb.xlsx.load(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer) } catch { throw new ImportError('The XLSX file could not be read. It may be corrupt or password-protected.') }
  const meta: FileMeta = {}
  const ins = wb.getWorksheet('Instructions')
  if (ins) {
    const kv: Record<string, string> = {}
    ins.eachRow((row) => { const k = cellValue(row.getCell(1).value); const v = cellValue(row.getCell(2).value); if (typeof k === 'string' && v != null) kv[k] = String(v) })
    meta.schema = kv.schema; meta.schemaVersion = kv.schema_version ? Number(kv.schema_version) : undefined; meta.recordType = kv.record_type
    meta.projectId = kv.project_id; meta.questionnaireVersionId = kv.questionnaire_version_id; meta.measurementId = kv.measurement_id; meta.measurementDate = kv.measurement_date
  }
  const tables: RawTable[] = []
  for (const ws of wb.worksheets) {
    if (['Instructions', 'Reference Data', 'Questions'].includes(ws.name)) continue
    if (ws.rowCount < 1) continue
    const headerRow = ws.getRow(1)
    const headers: string[] = []
    headerRow.eachCell({ includeEmpty: false }, (c, n) => { headers[n - 1] = String(cellValue(c.value) ?? '').trim() })
    const hs = Array.from(headers, (h) => h ?? '')
    if (hs.filter(Boolean).length < 2) continue
    if (ws.rowCount > LIMITS.maxRecords + 1) throw new ImportError(`Sheet "${ws.name}" has more than ${LIMITS.maxRecords} rows.`)
    const rows: Record<string, unknown>[] = []
    for (let r = 2; r <= ws.rowCount; r++) {
      const row = ws.getRow(r)
      const obj: Record<string, unknown> = {}
      let any = false
      hs.forEach((h, i) => { if (!h) return; const v = cellValue(row.getCell(i + 1).value); obj[h] = v; if (v !== null && v !== '') any = true })
      if (any) rows.push(obj)
    }
    tables.push({ name: ws.name, headers: hs.filter(Boolean), rows })
  }
  return { meta, tables }
}
