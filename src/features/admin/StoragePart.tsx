import { useEffect } from 'react'
import { blockAccount } from '../../cloud/api'
import { openStorage, useAdmin } from '../../store/admin'
import { bytesText, roomOf, type Level } from './limits'

function Bar({ name, about, level }: { name: string; about: string; level: Level }) {
  const percent = 100 * level.part
  return (
    <li>
      <p className="flex flex-wrap justify-between gap-x-4">
        <span className="font-medium">{name}</span>
        <span className="tabular-nums">{level.used} of {level.most} used, {percent > 0 && percent < 1 ? 'less than 1' : Math.round(percent)}%</span>
      </p>
      <progress className={`level h-3! tone-${level.tone}`} max={1} value={Math.min(1, level.part)} aria-label={name} />
      <p className="mt-1 text-sm text-text-secondary">{level.free} free. {about}{level.tone !== 'success' && ` ${level.tone === 'error' ? 'Nearly full.' : 'More than half.'} At the limit ${level.after}.`}</p>
    </li>
  )
}

const UNKNOWN = {
  'no-token': 'The server has no token to read this number from Cloudflare. Step 15 in docs/accounts.md makes one.',
  'no-answer': 'Cloudflare did not give this number. The log of the Worker says why.',
}

/** The two places that can get full, and who fills them. It is there without a click, because nobody else says when they are full. */
export default function StoragePart({ blocked, act }: { blocked: ReadonlySet<string>; act: { isBusy: boolean; run(work: (token: string) => Promise<unknown>): void } }) {
  const storage = useAdmin(state => state.storage)
  useEffect(() => { void openStorage() }, [])
  if (!storage) return <p role="status" className="text-text-secondary">Reading how full it is…</p>
  if ('problem' in storage) return <div role="alert" className="message tone-error flex flex-wrap items-center gap-3"><p className="flex-1 min-w-48">{storage.problem}</p><button className="key" onClick={() => void openStorage()}>Try again</button></div>
  const { database, files } = roomOf(storage)
  const accounts = storage.accounts.filter(one => one.database + one.files > 0)
  return (
    <>
      <ul className="max-w-2xl space-y-5" aria-label="Storage">
        <Bar name="Database" about="Boards with their older versions." level={database} />
        {files ? <Bar name="Files" about="Pictures, shared boards, data and copies of the database." level={files} />
          : <li><p className="font-medium">Files</p><p className="message mt-1">{UNKNOWN[storage.fileBytes as keyof typeof UNKNOWN]}</p></li>}
      </ul>
      <h3 className="mt-8 mb-3 text-lg">Accounts that use most</h3>
      {accounts.length === 0 ? <p className="text-text-secondary">Nobody has saved anything yet.</p> : (
        <>
          <ol className="max-w-2xl space-y-2.5" aria-label="Accounts that use most">
            {accounts.map(({ id, name, database: kept, files: filed }) => (
              <li key={id} className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="flex-1 min-w-40 wrap-anywhere">{name}</span>
                <span className="text-sm text-text-secondary tabular-nums">{bytesText(kept)} database, {bytesText(filed)} files</span>
                {blocked.has(id) ? <span className="text-sm text-text-secondary">Blocked</span>
                  : <button className="key" disabled={act.isBusy} aria-label={`Block the account: ${name}`} onClick={() => act.run(token => blockAccount(token, id, true))}>Block the account</button>}
              </li>
            ))}
          </ol>
          <p className="mt-3 max-w-2xl text-sm text-text-secondary">Files are the data and the shared boards. The small pictures in the list of boards are not counted here.</p>
        </>
      )}
    </>
  )
}
