import { Info } from 'lucide-react'
import { useState } from 'react'
import { fmt } from '../domain/calc'
import { useData } from './app'
import { Button, Dialog } from './kit'

/** One place for the methodological caveats, so pages do not repeat them. */
export function HowToRead() {
  const d = useData()
  const [open, setOpen] = useState(false)
  const { warningThreshold: warn, targetThreshold: target, minGroupSize } = d.project
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex h-9 items-center gap-1.5 text-sm font-medium text-accent hover:underline">
        <Info size={15} /> How to read these results
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="How to read these results" footer={<Button variant="primary" onClick={() => setOpen(false)}>Got it</Button>}>
        <ul className="list-disc space-y-2 pl-5 text-sm">
          <li>Every answer is on a 1–5 scale. A score at or below {fmt(warn)} is a warning; at or above {fmt(target)} is the target.</li>
          <li>A team’s score is the average of its valid answers. “N/A” answers are left out, not counted as zero.</li>
          <li>A “possible barrier” is the first ADKAR stage, in order, that is at or below the warning level. It is not necessarily the lowest score.</li>
          <li>Scores are what respondents reported. They show where to look, not why people answered that way, and a score that moved after an action does not prove the action caused it.</li>
          <li>Groups smaller than {minGroupSize} respondents are hidden so nobody can be singled out.</li>
          <li>The five ADKAR stages (Prosci) are used here as an illustration. This is not the official or a validated ADKAR tool.</li>
        </ul>
      </Dialog>
    </>
  )
}
