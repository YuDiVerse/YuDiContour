import { create } from 'zustand'
import { ApiProblem, createAccount, deleteAccount, getAccount, getAccountData, renameAccount, type Account } from '../cloud/api'
import type { Person, Provider } from '../cloud/firebase'
import { writeBoardFile } from '../core/data/boardFile'
import { download } from '../storage/files'
import { loadSync } from './cloud'
import { dropKeysOf } from './providers'
import { pathOf, replaceRoute } from './route'
import { forgetAccount, leaveAccount } from './session'
import { rememberSignedIn } from './signedIn'
import { namesWithout } from './tables'

/** Signing in and the account. Everything else in the app works without it. */

export type AccountStep =
  | { name: 'loading' }
  | { name: 'signed-out' }
  /** The browser does not know the address that the link of an email was sent to. */
  | { name: 'whose-link'; address: string }
  | { name: 'link-sent'; email: string }
  /** Firebase knows the person, and we have no account yet. */
  | { name: 'new'; person: Person }
  | { name: 'signed-in'; person: Person; account: Account }
  | { name: 'blocked'; person: Person }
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
const stepNow = () => useAccount.getState().step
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
    follow(firebase)
    await action(firebase)
  } catch (error) {
    if (error instanceof ApiProblem && firebase) return afterProblem(firebase, error)
    if (firebase) say(firebase.textOf(error), true)
    else {
      console.error('[sign-in]', error)
      say('Signing in could not be loaded. Check your connection and try again.', true)
    }
    // A connection that is gone does not sign anybody out
    if (stepNow().name === 'loading') show({ name: firebase && !await firebase.whoIsThere() ? 'signed-out' : 'failed' })
  }
}

let isFollowing = false
/** Another tab can sign in somebody else, or nobody. Then this page must not go on showing the old account. */
function follow(firebase: Firebase) {
  if (isFollowing) return
  isFollowing = true
  firebase.onPerson(uid => {
    const { step, isBusy } = useAccount.getState()
    if (isBusy || step.name === 'loading' || step.name === 'whose-link') return
    if (uid !== ('person' in step ? step.person.uid : null)) lookAgain()
  })
}

async function goOut(firebase: Firebase) {
  await firebase.leave()
  rememberSignedIn(null)
  show({ name: 'signed-out' })
}

async function afterProblem(firebase: Firebase, problem: ApiProblem) {
  if (problem.code === 'signed-out' || problem.code === 'sign-in-again') await goOut(firebase)
  // Without the account we know nothing, but what is on the page already stays there
  else if (stepNow().name === 'loading') show({ name: 'failed' })
  say(problem.code === 'sign-in-again' ? 'To be sure that it is you, sign in once more. Then you have five minutes to do this.' : problem.message, true)
}

function enterAs(person: Person, account: Account) {
  show({ name: 'signed-in', person, account })
  rememberSignedIn(account.id)
}

/** Looks whether this person has an account with us. */
async function enter(firebase: Firebase, person: Person) {
  show({ name: 'loading' })
  try {
    enterAs(person, await getAccount(await firebase.tokenOf(person)))
  } catch (error) {
    if (!(error instanceof ApiProblem) || (error.code !== 'no-account' && error.code !== 'blocked')) throw error
    // The boards that are listed can be of somebody else, who was here before
    if (error.code === 'no-account') rememberSignedIn(null)
    show({ name: error.code === 'blocked' ? 'blocked' : 'new', person })
  }
}

/** When the page opens. The address can be the link of an email, which is good for one time only. */
export function openAccount(): void {
  const address = location.href
  const mayBeLink = new URLSearchParams(location.search).has('oobCode')
  if (!mayBeLink && stepNow().name !== 'loading' && stepNow().name !== 'failed') return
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
    rememberSignedIn(null)
    show({ name: 'signed-out' })
  })
}

/** Finds out from the start who is there. */
export function lookAgain(): void {
  show({ name: 'loading' })
  openAccount()
}

async function finishLink(firebase: Firebase, email: string, address: string) {
  let person: Person
  try {
    person = await firebase.signInWithLink(email, address)
  } catch (error) {
    // The link is still good when only the address was wrong, or the connection was gone
    if (!firebase.isLinkUsed(error)) show({ name: 'whose-link', address })
    else show({ name: 'loading' })
    throw error
  }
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

export const makeAccount = (person: Person, name: string, isAdult: boolean) => run(async firebase => {
  enterAs(person, await createAccount(await firebase.tokenOf(person), name, isAdult))
})

export const rename = (person: Person, name: string) => run(async firebase => {
  show({ name: 'signed-in', person, account: await renameAccount(await firebase.tokenOf(person), name) })
  say('The name is saved.')
})

const change = (person: Person, provider: Provider, action: 'connect' | 'disconnect', text: string) => run(async firebase => {
  const changed = await firebase[action](person, provider)
  useAccount.setState(({ step }) => (step.name === 'signed-in' ? { step: { ...step, person: changed } } : {}))
  say(text)
})
export const connect = (person: Person, provider: Provider, name: string) => change(person, provider, 'connect', `You can sign in with ${name} now.`)
export const disconnect = (person: Person, provider: Provider, name: string) => change(person, provider, 'disconnect', `${name} is no longer connected.`)

export const downloadData = (person: Person) => run(async firebase => {
  const data = await getAccountData(await firebase.tokenOf(person))
  const boards = await (await loadSync()).everyBoard((done, all) => say(`Getting board ${done + 1} of ${all}…`))
  // Each board as in a file of its own, so that one can take it out and open it
  const files = boards.map(({ board, tables, ...about }) => ({ ...about, board: JSON.parse(writeBoardFile(board, tables)) as object }))
  download(new Blob([JSON.stringify({ ...data, boards: files }, null, 2)], { type: 'application/json' }), 'contour-account.json')
  const missing = [...new Set(boards.flatMap(({ board, tables }) => namesWithout(board, tables)))]
  say(missing.length === 0 ? 'Saved as contour-account.json. It has your account and all its boards with their data.'
    : `Saved as contour-account.json. It has your account and all its boards. This data is missing, because your account does not have it: ${missing.map(name => `“${name}”`).join(', ')}.`, missing.length > 0)
})

/** Others may use this browser too, so the boards of the account do not stay here. What the server does not have does. */
export const goAway = () => run(async firebase => {
  const left = await leaveAccount().catch((error: unknown) => {
    // Whoever wants to sign out has to get out
    console.error('[sign-in] The boards are still here:', error)
    return null
  })
  await goOut(firebase)
  if (left === null) return say('You are signed out. Your boards could not be taken out of this browser. Delete the data of this site in the settings of the browser if others use it too.', true)
  say(left === 0 ? 'You are signed out. The boards of your account are there when you sign in again.'
    : `You are signed out. ${left === 1 ? 'One board was' : `${left} boards were`} not sent to your account yet, and ${left === 1 ? 'it stays' : 'they stay'} in this browser. Sign in here again to see and send ${left === 1 ? 'it' : 'them'}.`)
})

/**
 * Removes the account at our side and the user at Firebase. Also for somebody who has just signed in and wants
 * no account: another tab can have made one meanwhile, so only the server can say that nothing is left.
 */
const remove = (person: Person, text: string) => run(async firebase => {
  const { id } = await deleteAccount(await firebase.tokenOf(person))
  await goOut(firebase)
  // The boards of it that are here belong to nobody now, and everybody on this browser sees them
  if (id !== null) {
    await dropKeysOf(id)
    await forgetAccount(id)
  }
  say(text)
})
export const removeAccount = (person: Person, isBlocked = false) =>
  remove(person, `${isBlocked ? 'Everything in your account is deleted, and the block stays.' : 'Your account is deleted.'} The boards that are in this browser stay here.`)
export const refuseAccount = (person: Person) => remove(person, 'No account was made, and your sign-in was removed.')
