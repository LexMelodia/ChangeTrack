import { db, type ChangeTrackDB } from '../db/db'
import { newId, nowIso, type AggregateTeamResult, type ImportBatch, type IndividualResponse, type Measurement } from '../domain/types'
import type { Format, RecordType } from './model'
import { buildRecords, type ValidationResult } from './validate'

export interface CommitInput {
  database?: ChangeTrackDB
  projectId: string
  measurement: Measurement
  newMeasurement: boolean
  fileName: string
  format: Format
  recordType: RecordType
  validation: ValidationResult
  replaceOverlaps: boolean
}

/** Atomically write all accepted records, the batch entry and (if needed) the new measurement. */
export async function commitImport(i: CommitInput): Promise<ImportBatch> {
  const database = i.database ?? db
  const t = nowIso()
  const batchId = newId('imp')
  const recs = buildRecords(i.validation, i.projectId, i.measurement.id, batchId, t)
  const batch: ImportBatch = {
    id: batchId, projectId: i.projectId, fileName: i.fileName, format: i.format, recordType: i.recordType, measurementId: i.measurement.id,
    createdMeasurement: i.newMeasurement, created: [], replaced: [], rejected: i.validation.rejectedRows, status: 'applied', createdAt: t,
  }
  await database.transaction('rw', database.tables, async () => {
    if (i.newMeasurement) await database.measurements.put(i.measurement)
    const teamIds = new Set([...recs.responses, ...recs.aggregates].map((r) => r.teamId))
    if (i.replaceOverlaps) {
      for (const teamId of teamIds) {
        const oldR = await database.responses.where('measurementId').equals(i.measurement.id).filter((r) => r.teamId === teamId).toArray()
        const oldA = await database.aggregates.where('measurementId').equals(i.measurement.id).filter((r) => r.teamId === teamId).toArray()
        // Individual imports add to existing individual responses; they only replace overlapping aggregates (and vice versa).
        const replaceR = i.recordType === 'aggregate' ? oldR : []
        const replaceA = oldA
        for (const r of replaceR) batch.replaced.push({ table: 'responses', record: r })
        for (const a of replaceA) batch.replaced.push({ table: 'aggregates', record: a })
        await database.responses.bulkDelete(replaceR.map((r) => r.id))
        await database.aggregates.bulkDelete(replaceA.map((r) => r.id))
      }
    }
    await database.responses.bulkAdd(recs.responses)
    await database.aggregates.bulkAdd(recs.aggregates)
    batch.created = [
      ...recs.responses.map((r) => ({ table: 'responses' as const, id: r.id, updatedAt: r.updatedAt })),
      ...recs.aggregates.map((r) => ({ table: 'aggregates' as const, id: r.id, updatedAt: r.updatedAt })),
    ]
    await database.batches.add(batch)
  })
  return batch
}

export class UndoConflict extends Error {}

/** Undo only if none of the imported records were edited or removed since the import. */
export async function undoBatch(batchId: string, database: ChangeTrackDB = db): Promise<void> {
  await database.transaction('rw', database.tables, async () => {
    const batch = await database.batches.get(batchId)
    if (!batch || batch.status !== 'applied') throw new UndoConflict('This import has already been undone.')
    const conflicts: string[] = []
    for (const c of batch.created) {
      const rec = await (c.table === 'responses' ? database.responses : database.aggregates).get(c.id)
      if (!rec) conflicts.push(`${c.id} was deleted`)
      else if (rec.updatedAt !== c.updatedAt) conflicts.push(`${c.id} was edited`)
    }
    if (conflicts.length) throw new UndoConflict(`Cannot undo: imported records changed after the import (${conflicts.slice(0, 3).join('; ')}${conflicts.length > 3 ? '…' : ''}).`)
    await database.responses.bulkDelete(batch.created.filter((c) => c.table === 'responses').map((c) => c.id))
    await database.aggregates.bulkDelete(batch.created.filter((c) => c.table === 'aggregates').map((c) => c.id))
    await database.responses.bulkPut(batch.replaced.filter((r) => r.table === 'responses').map((r) => r.record as IndividualResponse))
    await database.aggregates.bulkPut(batch.replaced.filter((r) => r.table === 'aggregates').map((r) => r.record as AggregateTeamResult))
    if (batch.createdMeasurement) {
      const left = (await database.responses.where('measurementId').equals(batch.measurementId).count()) + (await database.aggregates.where('measurementId').equals(batch.measurementId).count())
      if (left === 0) await database.measurements.delete(batch.measurementId)
    }
    await database.batches.update(batchId, { status: 'undone' })
  })
}
