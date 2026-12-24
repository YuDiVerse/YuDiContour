import { useEffect } from 'react'
import type { Person } from '../../cloud/firebase'
import { disconnectApp, readConnections, useConnecting } from '../../store/connecting'
import Link from '../../ui/Link'
import { useTask } from '../../ui/useTask'
import { timeText } from '../home/timeText'

const HOUR = 3600_000

/** The host, which the app has control over. Its name can be made up. */
const hostOf = (client: string) => (URL.canParse(client) ? new URL(client).hostname : '')

/** The apps that may use the boards. A disconnected one stops at once. */
export default function Connected({ person }: { person: Person }) {
  const connections = useConnecting(state => (state.owner === person.uid ? state.connections : null))
  const readAt = useConnecting(state => state.readAt)
  const { isBusy, problem, run } = useTask()
  useEffect(() => {
    void run(() => readConnections(person))
    // The rest is new with each picture of the page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [person.uid])
  return (
    <>
      {connections === null && !problem && <p role="status" className="text-sm text-text-secondary">Loading…</p>}
      {connections?.length === 0 && <p className="text-sm text-text-secondary">No app is connected. Claude and other AI apps can make boards for you, when you connect them.</p>}
      {connections !== null && connections.length > 0 && (
        <ul className="space-y-3">
          {connections.map(({ id, name, client, canWrite, usedAt }) => (
            <li key={id} className="flex items-center justify-between gap-3">
              <span className="min-w-0 wrap-anywhere">
                <b className="font-medium">{name}</b> <span className="text-sm text-text-secondary">{hostOf(client)}</span>
                <span className="block text-sm text-text-secondary">{canWrite ? 'Reads, makes and changes boards' : 'Only reads boards'} · last used {readAt - usedAt < HOUR ? 'within the last hour' : timeText(usedAt, readAt)}</span>
              </span>
              <button className="key" disabled={isBusy} aria-label={`Disconnect ${name}`} onClick={() => void run(() => disconnectApp(person, id))}>Disconnect</button>
            </li>
          ))}
        </ul>
      )}
      {problem && <p role="alert" className="message tone-error">{problem}</p>}
      <Link to={{ page: 'connect' }} className="key">How to connect an app</Link>
    </>
  )
}
