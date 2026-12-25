import { useState, type ReactNode } from 'react'
import type { Account } from '../../cloud/api'
import type { Person } from '../../cloud/firebase'
import { connect, disconnect, downloadData, goAway, removeAccount, rename, useAccount } from '../../store/account'
import { useBoardList } from '../../store/boardList'
import { askCloud, useCloud } from '../../store/cloud'
import Dialog from '../../ui/Dialog'
import Link from '../../ui/Link'
import AssistantKeys from './AssistantKeys'
import Connected from './Connected'
import { PROVIDERS } from './SignIn'

function Part({ title, children }: { title: string; children: ReactNode }) {
  return <section className="space-y-3 [&+&]:mt-9"><h2 className="text-xl">{title}</h2>{children}</section>
}

function NameForm({ name, person }: { name: string; person: Person }) {
  const [text, setText] = useState(name)
  const isBusy = useAccount(state => state.isBusy)
  return (
    <form className="flex items-end gap-2.5" onSubmit={event => { event.preventDefault(); void rename(person, text) }}>
      <label className="flex-1 min-w-0 text-sm font-medium">
        Name
        <input className="field mt-1 font-normal" required maxLength={60} autoComplete="name" value={text} onChange={({ target }) => setText(target.value)} />
      </label>
      <button className="key" disabled={isBusy || !text.trim() || text.trim() === name}>Save</button>
    </form>
  )
}

export function DeleteButton({ person, isBlocked = false }: { person: Person; isBlocked?: boolean }) {
  const [isAsking, setIsAsking] = useState(false)
  const away = useBoardList().boards.filter(({ isNewerInAccount }) => isNewerInAccount).length
  const isBusy = useAccount(state => state.isBusy)
  return (
    <>
      <button className="key key-danger" disabled={isBusy} onClick={() => { askCloud(); setIsAsking(true) }}>Delete my account</button>
      {isAsking && (
        <Dialog
          title="Delete your account?" onClose={() => setIsAsking(false)}
          actions={(
            <>
              <button className="key" onClick={() => setIsAsking(false)}>Keep it</button>
              <button className="key key-danger" onClick={() => { setIsAsking(false); void removeAccount(person, isBlocked) }}>Delete for ever</button>
            </>
          )}
        >
          <p>{isBlocked ? 'Your name, your email address and all boards of the account are removed from our server' : 'Your name, your email address, your sign-in and all boards of the account are removed from our server and from Firebase'}, with the trash, all older versions and what you have shared. Links to your boards stop working. This cannot be undone.</p>
          {isBlocked && <p className="mt-3">Your sign-in at Firebase stays, with your email address, and we keep its number. Otherwise a new account would end the block.</p>}
          <p className="mt-3">{away === 0 ? 'The boards in this browser stay here.' : `The boards in this browser stay here as they are. ${away === 1 ? 'One board is' : `${away} boards are`} only in your account, or newer there, and you would lose that. Use “Download my data” first if you want to keep ${away === 1 ? 'it' : 'them'}.`}</p>
        </Dialog>
      )}
    </>
  )
}

export default function Details({ account, person }: { account: Account; person: Person }) {
  const isBusy = useAccount(state => state.isBusy)
  const boards = useBoardList().boards.filter(({ isInAccount }) => isInAccount)
  const maxBoards = useCloud(state => state.maxBoards)
  return (
    <>
      <Part title="You">
        <NameForm key={account.name} name={account.name} person={person} />
        <p className="text-sm text-text-secondary">Your account has {boards.length === 1 ? '1 board' : `${boards.length} boards`}{maxBoards !== null && ` of ${maxBoards}`}. What you save is in <Link to={{ page: 'boards' }} className="link">My boards</Link> on every device where you sign in.</p>
      </Part>
      <Part title="Ways to sign in">
        <ul className="space-y-2.5">
          {PROVIDERS.map(({ id, name }) => {
            const isConnected = person.providers.includes(id)
            const isLast = isConnected && person.providers.length === 1 && !person.email
            return (
              <li key={id} className="flex items-center justify-between gap-3">
                <span><b className="font-medium">{name}</b> <span className="text-sm text-text-secondary">{isConnected ? 'connected' : 'not connected'}</span></span>
                <button className="key" disabled={isBusy || isLast} title={isLast ? 'This is your only way to sign in' : undefined} aria-label={`${isConnected ? 'Disconnect' : 'Connect'} ${name}`} onClick={() => (isConnected ? disconnect : connect)(person, id, name)}>{isConnected ? 'Disconnect' : 'Connect'}</button>
              </li>
            )
          })}
        </ul>
        {!person.email && person.providers.length === 1 && <p className="text-sm text-text-secondary">This is your only way to sign in, because we have no email address of you. Connect another one before you disconnect it.</p>}
        {person.email && <p className="text-sm text-text-secondary">A link to <b className="break-all">{person.email}</b> always works too.</p>}
        <button className="key" disabled={isBusy} onClick={goAway}>Sign out</button>
        <p className="text-sm text-text-secondary">Signing out takes the boards of your account out of this browser. They stay in your account.</p>
      </Part>
      <Part title="AI assistant"><AssistantKeys /></Part>
      <Part title="Connected apps"><Connected person={person} /></Part>
      {account.isAdmin && (
        <Part title="Administration">
          <p className="text-sm text-text-secondary">Boards that wait for the gallery, reports, and blocked accounts.</p>
          <Link to={{ page: 'admin' }} className="key">Open the administration</Link>
        </Part>
      )}
      <Part title="Your data">
        <div className="flex flex-wrap gap-2.5">
          <button className="key" disabled={isBusy} onClick={() => downloadData(person)}>Download my data</button>
          <DeleteButton person={person} />
        </div>
      </Part>
    </>
  )
}
