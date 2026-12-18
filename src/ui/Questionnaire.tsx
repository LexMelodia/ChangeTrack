import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { newQuestionId, publishQuestionnaire } from '../db/ops'
import { DIMENSIONS, DIMENSION_INFO, type Question } from '../domain/types'
import { useData } from './app'
import { Badge, Button, Card, Field, Input, useFeedback } from './kit'
import { plural } from './shared'

export function QuestionnaireEditor() {
  const d = useData()
  const { toast, confirm } = useFeedback()
  const current = d.versions[d.versions.length - 1]
  const [qs, setQs] = useState<Question[]>(current.questions)
  const [anchors, setAnchors] = useState<string[]>(current.anchors)
  const [seen, setSeen] = useState(current.id)
  if (seen !== current.id) { setSeen(current.id); setQs(current.questions); setAnchors(current.anchors) }
  const dirty = JSON.stringify(qs) !== JSON.stringify(current.questions) || JSON.stringify(anchors) !== JSON.stringify(current.anchors)
  const sameStructure = qs.length === current.questions.length && qs.every((q) => current.questions.some((c) => c.id === q.id && c.dimension === q.dimension))
  const valid = qs.length > 0 && qs.every((q) => q.text.trim()) && anchors.every((a) => a.trim())
  const used = (vid: string) => d.measurements.filter((m) => m.questionnaireVersionId === vid).length

  const publish = async () => {
    const ok = await confirm({
      title: `Publish version ${current.version + 1}?`, confirmLabel: 'Publish',
      body: sameStructure
        ? <p>The set of questions is unchanged (wording or labels only), so scores stay comparable with version {current.version}. Earlier assessments keep their original version.</p>
        : <p>You added or removed questions. Scores from this version <strong>will not be compared</strong> with earlier versions, and trend deltas across versions will be disabled. Earlier responses keep their original version.</p>,
    })
    if (!ok) return
    await publishQuestionnaire(d.project.id, qs.map((q) => ({ ...q, text: q.text.trim() })), anchors.map((a) => a.trim()), sameStructure)
    toast(`Published questionnaire version ${current.version + 1}.`)
  }
  return (
    <div className="space-y-4">
      <p className="text-sm text-sub">Editing creates a new published version. Existing assessments and their responses keep the version they were collected with. Current version: <strong>{current.version}</strong>.</p>
      <Card className="p-4">
        <h3 className="mb-2 font-semibold">Answer scale (1–5)</h3>
        <div className="grid gap-2 sm:grid-cols-5">{anchors.map((a, i) => <Field key={i} label={`${i + 1}`}><Input value={a} onChange={(e) => setAnchors(anchors.map((x, n) => (n === i ? e.target.value : x)))} /></Field>)}</div>
        <p className="mt-2 text-xs text-sub">A “Not applicable” option is always available and is excluded from scores.</p>
      </Card>
      {DIMENSIONS.map((dim) => (
        <Card key={dim} className="p-4">
          <div className="mb-2 flex items-center justify-between"><h3 className="font-semibold">{DIMENSION_INFO[dim].label}</h3>
            <Button small onClick={() => setQs([...qs, { id: newQuestionId(), dimension: dim, text: '' }])}><Plus size={14} /> Add question</Button></div>
          {qs.filter((q) => q.dimension === dim).map((q) => (
            <div key={q.id} className="mb-2 flex items-center gap-2">
              <Input aria-label={`Question text (${q.id})`} value={q.text} placeholder="Statement people rate from 1 to 5" onChange={(e) => setQs(qs.map((x) => (x.id === q.id ? { ...x, text: e.target.value } : x)))} />
              <Button variant="ghost" aria-label="Remove question" onClick={() => setQs(qs.filter((x) => x.id !== q.id))}><Trash2 size={15} /></Button>
            </div>))}
          {!qs.some((q) => q.dimension === dim) && <p className="text-sm text-warn">No questions: this dimension will have no score.</p>}
        </Card>))}
      <div className="flex flex-wrap items-center gap-2"><Button variant="primary" disabled={!dirty || !valid} onClick={publish}>Publish as version {current.version + 1}</Button>
        <Button disabled={!dirty} onClick={() => { setQs(current.questions); setAnchors(current.anchors) }}>Discard changes</Button>
        {dirty && !sameStructure && <Badge tone="warn">Question set changed: not comparable with earlier versions</Badge>}</div>
      <div><h3 className="mb-1 font-semibold">Version history</h3>
        <ul className="text-sm">{[...d.versions].reverse().map((v) => <li key={v.id} className="border-t border-line py-1.5">Version {v.version} · {v.questions.length} questions · used by {plural(used(v.id), 'assessment')}{v.compatibleWith.length ? ' · comparable with earlier version' : v.version > 1 ? ' · not comparable with earlier versions' : ''}</li>)}</ul></div>
    </div>
  )
}
