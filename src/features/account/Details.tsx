import { useState, type ReactNode } from 'react'
import type { Account } from '../../cloud/api'
import type { Person } from '../../cloud/firebase'
import { connect, disconnect, downloadData, goAway, removeAccount, rename, useAccount } from '../../store/account'
import Dialog from '../../ui/Dialog'
import { PROVIDERS } from './SignIn'

function Part({ title, children }: { title: string; children: ReactNode }) {
  return <section className="space-y-3 [&+&]:mt-9"><h2 className="text-xl">{title}</h2>{children}</section>
}

function NameForm({ name }: { name: string }) {
  const [text, setText] = useState(name)
  const isBusy = useAccount(state => state.isBusy)
  return (
    <form className="flex items-end gap-2.5" onSubmit={event => { event.preventDefault(); void rename(text) }}>
      <label className="flex-1 min-w-0 text-sm font-medium">
        Name
        <input className="field mt-1 font-normal" required maxLength={60} autoComplete="name" value={text} onChange={({ target }) => setText(target.value)} />
      </label>
      <button className="key" disabled={isBusy || !text.trim() || text.trim() === name}>Save</button>
    </form>
  )
}

export function DeleteButton() {
  const [isAsking, setIsAsking] = useState(false)
  const isBusy = useAccount(state => state.isBusy)
  return (
    <>
      <button className="key key-danger" disabled={isBusy} onClick={() => setIsAsking(true)}>Delete my account</button>
      {isAsking && (
        <Dialog
          title="Delete your account?" onClose={() => setIsAsking(false)}
          actions={(
            <>
              <button className="key" onClick={() => setIsAsking(false)}>Keep it</button>
              <button className="key key-danger" onClick={() => { setIsAsking(false); void removeAccount() }}>Delete for ever</button>
            </>
          )}
        >
          <p>Your name, your email address and your sign-in are removed from our server and from Firebase. This cannot be undone. The boards in this browser stay.</p>
        </Dialog>
      )}
    </>
  )
}

export default function Details({ account, person }: { account: Account; person: Person }) {
  const isBusy = useAccount(state => state.isBusy)
  return (
    <>
      <Part title="You">
        <NameForm key={account.name} name={account.name} />
        <p className="text-sm text-text-secondary">For now an account has only what you see here. Your boards are still in this browser and not on our server.</p>
      </Part>
      <Part title="Ways to sign in">
        <ul className="space-y-2.5">
          {PROVIDERS.map(({ id, name }) => {
            const isConnected = person.providers.includes(id)
            return (
              <li key={id} className="flex items-center justify-between gap-3">
                <span><b className="font-medium">{name}</b> <span className="text-sm text-text-secondary">{isConnected ? 'connected' : 'not connected'}</span></span>
                <button className="key" disabled={isBusy} aria-label={`${isConnected ? 'Disconnect' : 'Connect'} ${name}`} onClick={() => (isConnected ? disconnect(id, name) : connect(id, name))}>{isConnected ? 'Disconnect' : 'Connect'}</button>
              </li>
            )
          })}
        </ul>
        {person.email && <p className="text-sm text-text-secondary">A link to <b className="break-all">{person.email}</b> always works too.</p>}
        <button className="key" disabled={isBusy} onClick={goAway}>Sign out</button>
      </Part>
      <Part title="Your data">
        <div className="flex flex-wrap gap-2.5">
          <button className="key" disabled={isBusy} onClick={downloadData}>Download my data</button>
          <DeleteButton />
        </div>
      </Part>
    </>
  )
}
