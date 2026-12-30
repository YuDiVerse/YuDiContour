import { useEffect } from 'react'
import PageShell from '../../app/PageShell'
import { goAway, openAccount, quiet, useAccount, type AccountStep } from '../../store/account'
import Details, { DeleteButton } from './Details'
import { Said, SignInStep } from './SignIn'

const TITLES: Record<AccountStep['name'], string> = {
  loading: 'Account', failed: 'Account', blocked: 'Account', 'signed-in': 'Account', 'signed-out': 'Sign in', 'link-sent': 'Look into your mail', 'whose-link': 'Is this link yours?', new: 'Create your account',
}

const INTRO = 'You do not need an account to make boards, and they stay in this browser then. With an account you have them on all your devices, you can share them, and you can use the AI assistant with your own key. It is for people who are 18 or older.'

function Step({ step }: { step: AccountStep }) {
  switch (step.name) {
    case 'signed-in': return <Details account={step.account} person={step.person} />
    case 'blocked': return (
      <>
        <p className="mb-5">This account is blocked. The boards in this browser still work, and you can still delete the account.</p>
        <div className="flex flex-wrap gap-2.5"><button className="key" onClick={goAway}>Sign out</button><DeleteButton person={step.person} isBlocked /></div>
      </>
    )
    default: return <SignInStep step={step} intro={INTRO} />
  }
}

/** Signing in, and the account of who is signed in. For somebody without an account, only this page loads Firebase. */
export default function AccountPage() {
  const step = useAccount(state => state.step)
  useEffect(() => {
    openAccount()
    return quiet
  }, [])
  return (
    <PageShell>
      <div className="max-w-md mx-auto pt-8">
        <h1 className="mb-5 text-5xl max-sm:text-4xl">{TITLES[step.name]}</h1>
        <Said />
        <Step step={step} />
      </div>
    </PageShell>
  )
}
