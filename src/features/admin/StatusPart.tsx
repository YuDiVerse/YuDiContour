import { useState } from 'react'
import type { Status } from '../../cloud/api'
import { readStatus } from '../../store/admin'
import { useTask } from '../../ui/useTask'
import { timeText } from '../home/timeText'
import { isCopyOld, levelsOf } from './limits'

const COUNTS: readonly [keyof Status['counts'], string][] = [
  ['users', 'accounts'], ['newUsers', 'of them new in 7 days'], ['activeUsers', 'saved something in 30 days'], ['boards', 'boards'], ['shared', 'shared boards'], ['tables', 'tables of data'], ['connections', 'connected apps'],
]

/** How near the free limits of the day are. Cloudflare has no alarm for them on the free plan, so this is the place to look. */
export default function StatusPart() {
  const { isBusy, problem, run } = useTask()
  const [seen, setSeen] = useState<{ status: Status; at: number } | null>(null)
  const look = () => void run(async () => { setSeen({ status: await readStatus(), at: Date.now() }) })
  if (!seen) {
    return (
      <>
        {problem && <p role="alert" className="message tone-error mb-4">{problem}</p>}
        <p className="mb-4 max-w-xl text-text-secondary">How many accounts and boards there are, and how much of the free amounts of today is used. It counts every row, so it is not here by itself.</p>
        <button className="key" disabled={isBusy} onClick={look}>Show the numbers</button>
      </>
    )
  }
  const { status, at } = seen
  const { counts, used, copy } = status
  return (
    <>
      <dl className="flex flex-wrap gap-x-8 gap-y-3">
        {COUNTS.map(([name, text]) => <div key={name} className="flex flex-col-reverse"><dt className="text-sm text-text-secondary">{text}</dt><dd className="text-2xl font-display">{counts[name].toLocaleString('en')}</dd></div>)}
      </dl>
      {used !== null && <ul className="mt-6 max-w-2xl space-y-4" aria-label="Free amounts">
        {levelsOf(status).map(({ key, name, per, used: now, most, part, tone, after }) => (
          <li key={key}>
            <p className="flex flex-wrap justify-between gap-x-4"><span>{name}, {per}</span><span className="tabular-nums">{now} of {most}</span></p>
            <progress className={`level tone-${tone}`} max={1} value={Math.min(1, part)} aria-label={`${name}, ${per}`} />
            {tone !== 'success' && <p className="text-sm text-text-secondary">{tone === 'error' ? 'Nearly used up.' : 'More than half.'} At the limit {after}.</p>}
          </li>
        ))}
      </ul>}
      {used === null && <p className="message mt-6 max-w-2xl">Requests and rows are not here, because the server has no token to read them. Step 15 in docs/accounts.md makes one.</p>}
      {used !== null && used.length < 5 && <p role="status" className="message tone-warning mt-6 max-w-2xl">Cloudflare did not give all numbers. The log of the Worker says why.</p>}
      {counts.atTheirLimit > 0 && <p className="message tone-warning mt-4 max-w-2xl">{counts.atTheirLimit} {counts.atTheirLimit === 1 ? 'account has' : 'accounts have'} saved as much today as one may.</p>}
      <p className={`mt-4 max-w-2xl ${isCopyOld(status, at) ? 'message tone-warning' : 'text-text-secondary'}`}>
        {copy ? `The last copy of the database is from ${timeText(copy.finishedAt, at)} and has ${copy.rows.toLocaleString('en')} rows.` : 'There is no copy of the database yet.'} One is made every Sunday morning.
      </p>
      <button className="key mt-4" disabled={isBusy} onClick={look}>Count again</button>
      {problem && <p role="alert" className="message tone-error mt-4">{problem}</p>}
    </>
  )
}
