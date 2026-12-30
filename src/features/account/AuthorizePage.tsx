import { useEffect, useState } from 'react'
import PageShell from '../../app/PageShell'
import type { ConnectionRequest } from '../../cloud/api'
import type { Person } from '../../cloud/firebase'
import { openAccount, quiet, useAccount, type AccountStep } from '../../store/account'
import { answerQuestion, readQuestion, useConnecting } from '../../store/connecting'
import { Checkbox } from '../../ui/fields'
import Link from '../../ui/Link'
import { useTask } from '../../ui/useTask'
import { Said, SignInStep } from './SignIn'

/** An app sent the user here to ask whether it may use the boards. What the page says about the app comes from the app, except its domain. */

function Fact({ name, children }: { name: string; children: string }) {
  return <div className="flex flex-wrap gap-x-3 [&+&]:mt-1.5"><dt className="w-36 text-text-secondary">{name}</dt><dd className="font-medium wrap-anywhere">{children}</dd></div>
}

function Question({ request: { domain, host, isLocal, wantsToWrite }, person }: { request: ConnectionRequest; person: Person }) {
  const [canWrite, setCanWrite] = useState(true)
  const { isBusy, run } = useTask()
  const answer = (isAllowed: boolean) => void run(() => answerQuestion(person, isAllowed, canWrite && wantsToWrite))
  return (
    <>
      <p className="mb-5 text-text-secondary">It wants to use the boards in your account{person.email && <>, <b className="wrap-anywhere text-text-primary">{person.email}</b></>}. <Link to={{ page: 'account' }} className="link">Not your account?</Link></p>
      <dl className="tile p-4 text-sm">
        <Fact name="The app is from">{domain ?? 'an address that we do not know'}</Fact>
        <Fact name="Your answer goes to">{isLocal ? `${host}, which is this computer` : host}</Fact>
      </dl>
      {isLocal && <p className="message tone-warning mt-4">Only go on if you started this yourself a moment ago, in a program on this computer. Any program here could say that it is this app.</p>}
      <h2 className="mt-7 mb-3 text-xl">What it can do</h2>
      <p>It can read all boards of your account: their names, their code and their texts. Whoever runs the app gets to see them.</p>
      <div className="mt-3">
        {wantsToWrite && <Checkbox label="It can also make and change boards" help="The version from before stays, so you can go back. New code does not run before you press Run." isOn={canWrite} onChange={setCanWrite} />}
      </div>
      <p className="mt-4 text-sm text-text-secondary">It cannot share, publish or delete a board, and it does not see your keys for AI providers. You can disconnect it in your account at any time.</p>
      <div className="mt-6 flex flex-wrap gap-2.5">
        <button className="key key-main" disabled={isBusy} onClick={() => answer(true)}>Connect</button>
        <button className="key" disabled={isBusy} onClick={() => answer(false)}>Do not connect</button>
      </div>
    </>
  )
}

function Asked({ person }: { person: Person }) {
  const question = useConnecting(state => state.question)
  // The same person is a new object after each look at the sign-in
  const { uid } = person
  useEffect(() => {
    void readQuestion(person)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid])
  switch (question.name) {
    case 'loading': return <p role="status" className="text-text-secondary">Asking who the app is…</p>
    case 'asking': return <Question request={question.request} person={person} />
    case 'answered': return <p role="status">{question.isAllowed ? 'The app is connected. It takes over now, and you can close this page.' : 'The app is not connected. You can close this page.'}</p>
    case 'failed': return (
      <>
        <p role="alert" className="message tone-error mb-5">{question.text}</p>
        <div className="flex flex-wrap gap-2.5">
          <button className="key" onClick={() => void readQuestion(person)}>Try again</button>
          {question.back !== undefined && <a className="key" href={question.back}>Go back to {new URL(question.back).hostname}</a>}
        </div>
      </>
    )
  }
}

const titleOf = (step: AccountStep['name'], question: ReturnType<typeof useConnecting.getState>['question']) =>
  step !== 'signed-in' ? 'Sign in to connect an app' : question.name === 'asking' ? `Connect ${question.request.name}?` : question.name === 'failed' ? 'This did not work' : 'Connect an app'

export default function AuthorizePage() {
  const { step } = useAccount()
  const question = useConnecting(state => state.question)
  useEffect(() => {
    openAccount()
    return quiet
  }, [])
  return (
    <PageShell>
      <div className="max-w-md mx-auto pt-8">
        <h1 className="mb-5 text-5xl max-sm:text-4xl wrap-anywhere">{titleOf(step.name, question)}</h1>
        <Said />
        {step.name === 'signed-in' ? <Asked person={step.person} />
          : step.name === 'blocked' ? <p>This account is blocked, so no app can be connected to it.</p>
            : <SignInStep step={step} intro="An app wants to use your boards. After you have signed in, you see which app it is, and you decide. If the link of an email opens another page, come back to this one then." />}
      </div>
    </PageShell>
  )
}
