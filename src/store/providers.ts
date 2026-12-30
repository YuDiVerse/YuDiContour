import { create } from 'zustand'
import { checkAddress } from '../ai/address'
import { adapterFor, PROVIDERS, ProviderProblem, type Access, type Model, type ProviderName } from '../ai/provider'
import { ApiProblem, getKeySecret } from '../cloud/api'
import { forgetKey, forgetKeysOf, loadKeys, storeKey, type Lock, type StoredAccess } from '../storage/keys'
import { prefer, usePreferences } from './preferences'
import { accountIdNow, useSignedIn } from './signedIn'

/**
 * Which providers of AI models the user has given a key for, and which one is asked. The keys belong to the account that is
 * signed in and to this browser: our server gives a secret that opens them here, and it never gets a key.
 */

interface Providers {
  entries: Readonly<Partial<Record<ProviderName, StoredAccess>>>
  /** False until the server and the browser have answered. */
  isKnown: boolean
  /** Why the keys cannot be opened now. */
  problem: string | null
}

export const useProviders = create<Providers>(() => ({ entries: {}, isKnown: false, problem: null }))
const { getState, setState } = useProviders

/** Of who is signed in. It is only here, and gone with the page. */
let lock: Lock | null = null
let loading: Promise<void> | null = null

/** Nothing of an account stays in the page when somebody else is there, or nobody. */
function close(): void {
  lock = null
  loading = null
  setState({ entries: {}, isKnown: false, problem: null })
}
useSignedIn.subscribe(({ accountId }, before) => { if (accountId !== before.accountId) close() })

async function askForLock(): Promise<Lock> {
  const firebase = await import('../cloud/firebase').catch(() => { throw new ApiProblem('offline') })
  const person = await firebase.whoIsThere()
  if (!person) throw new ApiProblem('signed-out')
  const token = await firebase.tokenOf(person).catch((error: unknown) => { throw new ApiProblem(firebase.isOffline(error) ? 'offline' : 'signed-out') })
  const { id, secret } = await getKeySecret(token)
  return { owner: id, secret }
}

const PROBLEMS: Partial<Record<ApiProblem['code'], string>> = {
  offline: 'Your key opens only while you are signed in, and the server cannot be reached. Check your connection and try again.',
  resting: 'Your key cannot be opened now, because the server does no more today. It goes on after midnight UTC.',
}

async function open(): Promise<void> {
  const accountId = accountIdNow()
  /** Somebody else can sign in meanwhile. */
  const isStill = () => accountIdNow() === accountId
  setState({ problem: null })
  try {
    const asked = await askForLock()
    if (!isStill()) return
    // Another tab has just signed in somebody else, and this one will know it in a moment
    if (asked.owner !== accountId) throw new ApiProblem('signed-out')
    // Without storage, a key is there until the page closes
    const entries = await loadKeys(asked).catch(() => ({}))
    if (!isStill()) return
    lock = asked
    setState({ entries, isKnown: true })
  } catch (error) {
    if (!(error instanceof ApiProblem)) console.error('[providers]', error)
    if (isStill()) setState({ problem: error instanceof ApiProblem ? PROBLEMS[error.code] ?? error.message : 'Your key could not be opened. Try again.' })
  }
}

/** Opens the keys of who is signed in, once. After a problem it can be asked again. */
export function loadProviders(): Promise<void> {
  if (accountIdNow() === null || getState().isKnown) return Promise.resolve()
  if (loading) return loading
  const own = loading = open().finally(() => { if (loading === own) loading = null })
  return own
}

/** The one that the user chose, or else one that has a key. */
export function accessNow({ entries }: Pick<Providers, 'entries'>, chosen: ProviderName): StoredAccess | null {
  return entries[chosen] ?? Object.values(entries)[0] ?? null
}
export const currentAccess = () => accessNow(getState(), usePreferences.getState().assistant)

/** For everything that leaves the browser: none of them may be in it. */
export const knownKeys = (): string[] => Object.values(getState().entries).map(({ key }) => key).filter(key => key !== '')

/** Asks the provider for its models, which only works with a good key and costs nothing. */
export async function testAccess(access: Access, signal: AbortSignal): Promise<Model[]> {
  const models = await (await adapterFor(access.provider)).models(access, signal)
  if (models.length === 0) throw new ProviderProblem('no-model')
  return models
}

/** The account that a change belongs to. */
function lockNow(): Lock {
  if (!lock) throw new Error('You are not signed in any more. Sign in again.')
  return lock
}

async function put(access: StoredAccess, own: Lock): Promise<void> {
  // The user can sign out while the provider answers
  if (lock !== own) throw new Error('You are not signed in any more. Sign in again.')
  const show = (one: StoredAccess) => setState(({ entries }) => ({ entries: { ...entries, [one.provider]: one } }))
  show(access)
  // Without storage, it is there until the page closes
  await storeKey(access, own).catch(() => { if (lock === own) show({ ...access, isForTab: true }) })
}

const chosenFrom = (models: readonly Model[], wanted: string | null) => models.find(({ id }) => id === wanted)

/** Tests a new key, keeps it, and chooses its provider. Nothing is kept when it does not work. */
export async function saveAccess(typed: Access, isForTab: boolean, signal: AbortSignal): Promise<Model[]> {
  const own = lockNow()
  const access = { ...typed, key: typed.key.trim() }
  if (access.provider === 'compatible') {
    const checked = checkAddress(access.address ?? '')
    if (!checked.ok) throw new Error(checked.message)
    access.address = checked.address
  }
  const models = await testAccess(access, signal)
  const { usualModel } = PROVIDERS[access.provider]
  const model = chosenFrom(models, getState().entries[access.provider]?.model ?? null) ?? chosenFrom(models, usualModel) ?? models[0]
  await put({ ...access, isForTab, model: model.id, modelLabel: model.label, price: model.price }, own)
  prefer({ assistant: access.provider })
  return models
}

export async function chooseModel(provider: ProviderName, { id, label, price }: Model): Promise<void> {
  const access = getState().entries[provider]
  if (access) await put({ ...access, model: id, modelLabel: label, price }, lockNow())
}

/** Fails when the browser still has the key, because the user has to know that. */
export async function forgetAccess(provider: ProviderName): Promise<void> {
  const own = lockNow()
  await forgetKey(own.owner, provider)
  if (lock === own) setState(({ entries: { [provider]: _, ...entries } }) => ({ entries }))
}

/** The account is gone, and with it what opens its keys. */
export const dropKeysOf = (accountId: string): Promise<void> => forgetKeysOf(accountId).catch((error: unknown) => console.error('[providers]', error))
