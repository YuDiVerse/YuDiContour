import { useEffect } from 'react'
import PageShell from '../../app/PageShell'
import { goAway, openAccount, quiet, useAccount, type AccountStep } from '../../store/account'
import Details, { DeleteButton } from './Details'
import { LinkSent, NewAccount, Ways, WhoseLink } from './SignIn'

const TITLES: Record<AccountStep['name'], string> = {
  loading: 'Account', failed: 'Account', blocked: 'Account', 'signed-in': 'Account', 'signed-out': 'Sign in', 'link-sent': 'Look into your mail', 'whose-link': 'Is this link yours?', new: 'Create your account',
}

function Step({ step }: { step: AccountStep }) {
  switch (step.name) {
    case 'loading': return <p role="status" className="text-text-secondary">Loading…</p>
    case 'signed-out': return <Ways />
    case 'link-sent': return <LinkSent email={step.email} />
    case 'whose-link': return <WhoseLink address={step.address} />
    case 'new': return <NewAccount person={step.person} />
    case 'signed-in': return <Details account={step.account} person={step.person} />
    case 'blocked': return (
      <>
        <p className="mb-5">This account is blocked. The boards in this browser still work, and you can still delete the account.</p>
        <div className="flex flex-wrap gap-2.5"><button className="key" onClick={goAway}>Sign out</button><DeleteButton person={step.person} isBlocked /></div>
      </>
    )
    case 'failed': return <button className="key key-main" onClick={openAccount}>Try again</button>
  }
}

/** Signing in, and the account of who is signed in. For somebody without an account, only this page loads Firebase. */
export default function AccountPage() {
  const { step, said } = useAccount()
  useEffect(() => {
    openAccount()
    return quiet
  }, [])
  return (
    <PageShell>
      <div className="max-w-md mx-auto pt-8">
        <h1 className="mb-5 text-5xl max-sm:text-4xl">{TITLES[step.name]}</h1>
        {said && <p role={said.isProblem ? 'alert' : 'status'} className={`message mb-6 ${said.isProblem ? 'tone-error' : 'tone-success'}`}>{said.text}</p>}
        <Step step={step} />
      </div>
    </PageShell>
  )
}
