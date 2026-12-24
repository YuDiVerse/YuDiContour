import { useState } from 'react'
import type { Person, Provider } from '../../cloud/firebase'
import { confirmLink, lookAgain, makeAccount, openAccount, refuseAccount, sendLink, signInWith, useAccount, type AccountStep } from '../../store/account'
import { Checkbox } from '../../ui/fields'
import Icon from '../../ui/Icon'

export const PROVIDERS: readonly { id: Provider; name: string }[] = [{ id: 'google.com', name: 'Google' }, { id: 'github.com', name: 'GitHub' }]

function EmailForm({ text, onSend }: { text: string; onSend: (email: string) => void }) {
  const [email, setEmail] = useState('')
  const isBusy = useAccount(state => state.isBusy)
  return (
    <form className="space-y-3" onSubmit={event => { event.preventDefault(); onSend(email.trim()) }}>
      <label className="block text-sm font-medium">
        Email address
        <input className="field mt-1 font-normal" type="email" required autoComplete="email" maxLength={320} value={email} onChange={({ target }) => setEmail(target.value)} />
      </label>
      <button className="key w-full" disabled={isBusy}>{text}</button>
    </form>
  )
}

/** What went well or wrong with the last step. */
export function Said() {
  const said = useAccount(state => state.said)
  return said && <p role={said.isProblem ? 'alert' : 'status'} className={`message mb-6 ${said.isProblem ? 'tone-error' : 'tone-success'}`}>{said.text}</p>
}

/** All ways to sign in. */
function Ways({ intro }: { intro: string }) {
  const isBusy = useAccount(state => state.isBusy)
  return (
    <>
      <p className="text-text-secondary">{intro}</p>
      <div className="mt-6 space-y-2.5">
        {PROVIDERS.map(({ id, name }) => <button key={id} className="key key-solid w-full" disabled={isBusy} onClick={() => signInWith(id)}>Continue with {name}</button>)}
      </div>
      <p className="my-5 flex items-center gap-3 text-sm text-text-secondary before:flex-1 before:h-px before:bg-line after:flex-1 after:h-px after:bg-line">or without a password</p>
      <EmailForm text="Send me a link" onSend={sendLink} />
    </>
  )
}

function LinkSent({ email }: { email: string }) {
  return (
    <>
      <p>We sent a link to <b className="break-all">{email}</b>. Open it in this browser, and you are signed in.</p>
      <p className="mt-2 text-text-secondary">It can take a minute. If nothing comes, look into the folder for spam.</p>
      <button className="key mt-5" onClick={lookAgain}><Icon name="back" className="w-4 h-4" />Use another way</button>
    </>
  )
}

function WhoseLink({ address }: { address: string }) {
  return (
    <>
      <p className="mb-5 text-text-secondary">To be sure that the link is yours, enter the address that it was sent to.</p>
      <EmailForm text="Sign in" onSend={email => confirmLink(email, address)} />
    </>
  )
}

/** The person is known, and there is no account before the confirmation of age. */
function NewAccount({ person }: { person: Person }) {
  const [name, setName] = useState(person.name?.slice(0, 60) ?? '')
  const [isAdult, setIsAdult] = useState(false)
  const isBusy = useAccount(state => state.isBusy)
  return (
    <form className="space-y-5" onSubmit={event => { event.preventDefault(); void makeAccount(person, name, isAdult) }}>
      <p className="text-text-secondary">You are signed in{person.email && <> as <b className="break-all text-text-primary">{person.email}</b></>}. One step is left.</p>
      <label className="block text-sm font-medium">
        Your name
        <input className="field mt-1 font-normal" required maxLength={60} autoComplete="name" value={name} onChange={({ target }) => setName(target.value)} />
      </label>
      <Checkbox label="I am 18 or older" help="We store when you confirmed this, and not your date of birth." isOn={isAdult} onChange={setIsAdult} />
      <div className="flex flex-wrap gap-2.5">
        <button className="key key-main" disabled={isBusy || !isAdult || !name.trim()}>Create account</button>
        <button type="button" className="key" disabled={isBusy} onClick={() => refuseAccount(person)}>I do not want an account</button>
      </div>
    </form>
  )
}

/** Everything up to the moment when the account is there. `intro`: why somebody should sign in. */
export function SignInStep({ step, intro }: { step: Exclude<AccountStep, { name: 'signed-in' | 'blocked' }>; intro: string }) {
  switch (step.name) {
    case 'loading': return <p role="status" className="text-text-secondary">Loading…</p>
    case 'signed-out': return <Ways intro={intro} />
    case 'link-sent': return <LinkSent email={step.email} />
    case 'whose-link': return <WhoseLink address={step.address} />
    case 'new': return <NewAccount person={step.person} />
    case 'failed': return <button className="key key-main" onClick={openAccount}>Try again</button>
  }
}
