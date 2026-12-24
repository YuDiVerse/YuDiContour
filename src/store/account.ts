import { create } from 'zustand'
import { ApiProblem, createAccount, deleteAccount, getAccount, getAccountData, renameAccount, type Account } from '../cloud/api'
import type { Person, Provider } from '../cloud/firebase'
import { download } from '../storage/files'
import { pathOf, replaceRoute } from './route'
import { rememberSignedIn } from './signedIn'

/** Signing in and the account. Everything else in the app works without it. */

export type AccountStep =
  | { name: 'loading' }
  | { name: 'signed-out' }
  /** The link in the email was opened in a browser that did not ask for it. */
  | { name: 'whose-link'; address: string }
  | { name: 'link-sent'; email: string }
  /** Firebase knows the person, and we have no account yet. */
  | { name: 'new'; person: Person }
  | { name: 'signed-in'; person: Person; account: Account }
  | { name: 'blocked' }
  /** Something did not answer, so we do not know. */
  | { name: 'failed' }

interface AccountState {
  step: AccountStep
  isBusy: boolean
  said: { text: string; isProblem?: boolean } | null
}

export const useAccount = create<AccountState>(() => ({ step: { name: 'loading' }, isBusy: false, said: null }))

const EMAIL = 'contour-email-for-link'

type Firebase = typeof import('../cloud/firebase')
const loadFirebase = (): Promise<Firebase> => import('../cloud/firebase')

const show = (step: AccountStep) => useAccount.setState({ step })
const say = (text: string, isProblem = false) => useAccount.setState({ said: { text, isProblem } })
export const quiet = () => useAccount.setState({ said: null })

/** Storage can be blocked. Then the user types the address again. */
function emailForLink(change?: string | null): string | null {
  try {
    if (change === null) localStorage.removeItem(EMAIL)
    else if (change !== undefined) localStorage.setItem(EMAIL, change)
    return localStorage.getItem(EMAIL)
  } catch {
    return null
  }
}

/** One thing at a time. What goes wrong is shown on the page. */
async function run(action: (firebase: Firebase) => Promise<void>): Promise<void> {
  if (useAccount.getState().isBusy) return
  useAccount.setState({ isBusy: true, said: null })
  try {
    await attempt(action)
  } finally {
    useAccount.setState({ isBusy: false })
  }
}

async function attempt(action: (firebase: Firebase) => Promise<void>): Promise<void> {
  let firebase: Firebase | undefined
  try {
    firebase = await loadFirebase()
    await action(firebase)
  } catch (error) {
    if (!firebase) {
      console.error('[sign-in]', error)
      say('Signing in could not be loaded. Check your connection and try again.', true)
      if (useAccount.getState().step.name === 'loading') show({ name: 'failed' })
    } else if (error instanceof ApiProblem) {
      await afterProblem(firebase, error)
    } else {
      say(firebase.textOf(error), true)
      if (useAccount.getState().step.name === 'loading') show({ name: 'signed-out' })
    }
  }
}

async function goOut(firebase: Firebase) {
  await firebase.leave()
  rememberSignedIn(false)
  show({ name: 'signed-out' })
}

async function afterProblem(firebase: Firebase, problem: ApiProblem) {
  if (problem.code === 'blocked') return show({ name: 'blocked' })
  if (problem.code === 'signed-out' || problem.code === 'sign-in-again') await goOut(firebase)
  // Without the account we know nothing, but what is on the page already stays there
  else if (useAccount.getState().step.name === 'loading') show({ name: 'failed' })
  say(problem.code === 'sign-in-again' ? 'To be sure that it is you, sign in once more. Then you have five minutes to delete the account.' : problem.message, true)
}

/** Looks whether this person has an account with us. */
async function enter(firebase: Firebase, person: Person) {
  show({ name: 'loading' })
  try {
    show({ name: 'signed-in', person, account: await getAccount(await firebase.tokenNow()) })
    rememberSignedIn(true)
  } catch (error) {
    if (!(error instanceof ApiProblem) || error.code !== 'no-account') throw error
    show({ name: 'new', person })
  }
}

/** When the page opens. The address can be the link of an email, which is good for one time only. */
export function openAccount(): void {
  const { step } = useAccount.getState()
  const address = location.href
  const mayBeLink = new URLSearchParams(location.search).has('oobCode')
  if (!mayBeLink && step.name !== 'loading' && step.name !== 'failed') return
  void run(async firebase => {
    show({ name: 'loading' })
    if (mayBeLink && firebase.isLink(address)) {
      // Not in the history, and not in the address that somebody copies
      replaceRoute({ page: 'account' })
      const email = emailForLink()
      if (!email) return show({ name: 'whose-link', address })
      return finishLink(firebase, email, address)
    }
    const person = await firebase.whoIsThere()
    if (person) return enter(firebase, person)
    rememberSignedIn(false)
    show({ name: 'signed-out' })
  })
}

async function finishLink(firebase: Firebase, email: string, address: string) {
  const person = await firebase.signInWithLink(email, address)
  emailForLink(null)
  await enter(firebase, person)
}

export const confirmLink = (email: string, address: string) => run(firebase => finishLink(firebase, email, address))
export const signInWith = (provider: Provider) => run(async firebase => enter(firebase, await firebase.signInWith(provider)))

export const sendLink = (email: string) => run(async firebase => {
  await firebase.sendLink(email, location.origin + pathOf({ page: 'account' }))
  emailForLink(email)
  show({ name: 'link-sent', email })
})

export const startAgain = () => { quiet(); show({ name: 'signed-out' }) }

export const makeAccount = (person: Person, name: string, isAdult: boolean) => run(async firebase => {
  show({ name: 'signed-in', person, account: await createAccount(await firebase.tokenNow(), name, isAdult) })
  rememberSignedIn(true)
})

/** Somebody signed in but wants no account. Then nothing of it stays at Firebase either. */
export const refuseAccount = () => run(async firebase => {
  const isForgotten = await firebase.forgetPerson()
  await goOut(firebase)
  say(isForgotten ? 'No account was made, and your sign-in was removed.' : 'You are signed out. To remove your sign-in too, sign in once more and choose this again.')
})

export const rename = (name: string) => run(async firebase => {
  const account = await renameAccount(await firebase.tokenNow(), name)
  useAccount.setState(({ step }) => (step.name === 'signed-in' ? { step: { ...step, account } } : {}))
  say('The name is saved.')
})

const change = (provider: Provider, action: 'connect' | 'disconnect', text: string) => run(async firebase => {
  const person = await firebase[action](provider)
  useAccount.setState(({ step }) => (step.name === 'signed-in' ? { step: { ...step, person } } : {}))
  say(text)
})
export const connect = (provider: Provider, name: string) => change(provider, 'connect', `You can sign in with ${name} now.`)
export const disconnect = (provider: Provider, name: string) => change(provider, 'disconnect', `${name} is no longer connected.`)

export const downloadData = () => run(async firebase => {
  const data = await getAccountData(await firebase.tokenNow())
  download(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), 'contour-account.json')
  say('Saved as contour-account.json. Your boards are files of their own, see Share on each board.')
})

export const goAway = () => run(async firebase => {
  await goOut(firebase)
  say('You are signed out. Your boards are still in this browser.')
})

/** Removes the account at our side and the user at Firebase. */
export const removeAccount = () => run(async firebase => {
  await deleteAccount(await firebase.tokenNow())
  await goOut(firebase)
  say('Your account is deleted. Your boards are still in this browser.')
})
