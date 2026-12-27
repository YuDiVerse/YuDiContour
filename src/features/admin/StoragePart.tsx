import { useEffect, useState } from 'react'
import { blockAccount, type Storage } from '../../cloud/api'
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

interface AccountsProps { blocked: ReadonlySet<string>; act: { isBusy: boolean; run(work: (token: string) => Promise<unknown>): void } }

/** So many are there without a click. */
const FEW = 10
const { VITE_FIREBASE_PROJECT: project } = import.meta.env as Record<string, string | undefined>

function CopyUid({ name, uid }: { name: string; uid: string }) {
  const [said, setSaid] = useState('Copy UID')
  const copy = () => navigator.clipboard.writeText(uid).then(() => setSaid('Copied'), () => setSaid('Select it'))
  return <button className="key" aria-label={`${said}: ${name}`} onClick={() => void copy()}>{said}</button>
}

function Accounts({ storage: { accounts, hasMore }, blocked, act }: { storage: Storage } & AccountsProps) {
  const [isAll, setIsAll] = useState(false)
  return (
    <>
      <h3 className="mt-8 mb-1 text-lg">Accounts</h3>
      <p className="mb-4 max-w-2xl text-sm text-text-secondary">
        Those that use most come first. The UID finds the person{' '}
        {project ? <a href={`https://console.firebase.google.com/project/${project}/authentication/users`} target="_blank" rel="noopener" className="link">in Firebase</a> : 'in Firebase'}, with the email address. Files are the data and the shared boards. The small pictures in the list of boards are not counted here.
      </p>
      <ol className="max-w-3xl divide-y divide-line" aria-label="Accounts">
        {(isAll ? accounts : accounts.slice(0, FEW)).map(({ id, uid, name, database, files }) => (
          <li key={id} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 py-2.5">
            <span className="flex-1 min-w-60 wrap-anywhere">{name || 'No name'}<code className="block text-xs text-text-secondary select-all">{uid}</code></span>
            <span className="text-sm text-text-secondary tabular-nums">{bytesText(database)} database, {bytesText(files)} files</span>
            <CopyUid name={name || uid} uid={uid} />
            {blocked.has(id) ? <span className="text-sm text-text-secondary">Blocked</span>
              : <button className="key" disabled={act.isBusy} aria-label={`Block the account: ${name || uid}`} onClick={() => act.run(token => blockAccount(token, id, true))}>Block the account</button>}
          </li>
        ))}
      </ol>
      {!isAll && accounts.length > FEW && <button className="key mt-3" onClick={() => setIsAll(true)}>Show all {accounts.length.toLocaleString('en')} accounts</button>}
      {isAll && hasMore && <p className="mt-3 text-sm text-text-secondary">There are more accounts, which use less than these.</p>}
    </>
  )
}

/** The two places that can get full, and who fills them. It is there without a click, because nobody else says when they are full. */
export default function StoragePart({ blocked, act }: AccountsProps) {
  const storage = useAdmin(state => state.storage)
  useEffect(() => { void openStorage() }, [])
  if (!storage) return <p role="status" className="text-text-secondary">Reading how full it is…</p>
  if ('problem' in storage) return <div role="alert" className="message tone-error flex flex-wrap items-center gap-3"><p className="flex-1 min-w-48">{storage.problem}</p><button className="key" onClick={() => void openStorage()}>Try again</button></div>
  const { database, files } = roomOf(storage)
  return (
    <>
      <ul className="max-w-2xl space-y-5" aria-label="Storage">
        <Bar name="Database" about="Boards with their older versions." level={database} />
        {files ? <Bar name="Files" about="Pictures, shared boards, data and copies of the database." level={files} />
          : <li><p className="font-medium">Files</p><p className="message mt-1">{UNKNOWN[storage.fileBytes as keyof typeof UNKNOWN]}</p></li>}
      </ul>
      <Accounts storage={storage} blocked={blocked} act={act} />
    </>
  )
}
