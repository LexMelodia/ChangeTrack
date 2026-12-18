import { DEMO_PROJECT_ID } from '../db/demo'
import { useApp } from './app'

const FILES = [
  { file: 'copilot-responses.xlsx', label: 'Individual responses (Excel)', note: 'valid' },
  { file: 'copilot-responses.csv', label: 'Individual responses (CSV)', note: 'valid' },
  { file: 'copilot-team-scores.xml', label: 'Team scores (XML)', note: 'valid' },
  { file: 'copilot-responses-with-errors.csv', label: 'Responses with 4 deliberate errors (CSV)', note: 'shows the validation report' },
]

/** Downloadable fictional files, only for the Copilot demo project whose teams and questions they match. */
export function SampleFiles() {
  const { data } = useApp()
  if (data?.project.id !== DEMO_PROJECT_ID) return null
  return (
    <div className="mt-4 rounded-md border border-line px-3 py-3" aria-label="Sample files">
      <h3 className="text-sm font-semibold">Try with sample files</h3>
      <p className="mt-0.5 text-xs text-sub">Fictional data that matches this demo. Download one, then import it into “A new assessment…”.</p>
      <ul className="mt-2 space-y-1 text-sm">
        {FILES.map((f) => (
          <li key={f.file}><a className="font-medium text-accent hover:underline" href={`${import.meta.env.BASE_URL}samples/${f.file}`} download>{f.label}</a> <span className="text-xs text-sub">· {f.note}</span></li>
        ))}
      </ul>
    </div>
  )
}
