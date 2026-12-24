import { create } from 'zustand'
import { checkAddress } from '../ai/address'
import { adapterFor, PROVIDERS, ProviderProblem, type Access, type Model, type ProviderName } from '../ai/provider'
import { forgetKey, loadKeys, storeKey, type StoredAccess } from '../storage/keys'
import { prefer, usePreferences } from './preferences'

/** Which providers of AI models the user has given a key for, and which one is asked. */

interface Providers {
  entries: Readonly<Partial<Record<ProviderName, StoredAccess>>>
  /** False until the browser has answered. */
  isKnown: boolean
}

export const useProviders = create<Providers>(() => ({ entries: {}, isKnown: false }))
const { getState, setState } = useProviders

export async function loadProviders(): Promise<void> {
  try {
    setState({ entries: await loadKeys(), isKnown: true })
  } catch {
    // Without storage, a key is there until the page closes
    setState({ isKnown: true })
  }
}

/** The one that the user chose, or else one that has a key. */
export function accessNow({ entries }: Providers, chosen: ProviderName): StoredAccess | null {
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

async function put(access: StoredAccess): Promise<void> {
  const show = (one: StoredAccess) => setState(({ entries }) => ({ entries: { ...entries, [one.provider]: one } }))
  show(access)
  // Without storage, it is there until the page closes
  await storeKey(access).catch(() => show({ ...access, isForTab: true }))
}

const chosenFrom = (models: readonly Model[], wanted: string | null) => models.find(({ id }) => id === wanted)

/** Tests a new key, keeps it, and chooses its provider. Nothing is kept when it does not work. */
export async function saveAccess(typed: Access, isForTab: boolean, signal: AbortSignal): Promise<Model[]> {
  const access = { ...typed, key: typed.key.trim() }
  if (access.provider === 'compatible') {
    const checked = checkAddress(access.address ?? '')
    if (!checked.ok) throw new Error(checked.message)
    access.address = checked.address
  }
  const models = await testAccess(access, signal)
  const { usualModel } = PROVIDERS[access.provider]
  const model = chosenFrom(models, getState().entries[access.provider]?.model ?? null) ?? chosenFrom(models, usualModel) ?? models[0]
  await put({ ...access, isForTab, model: model.id, modelLabel: model.label, price: model.price })
  prefer({ assistant: access.provider })
  return models
}

export async function chooseModel(provider: ProviderName, { id, label, price }: Model): Promise<void> {
  const access = getState().entries[provider]
  if (access) await put({ ...access, model: id, modelLabel: label, price })
}

/** Fails when the browser still has the key, because the user has to know that. */
export async function forgetAccess(provider: ProviderName): Promise<void> {
  await forgetKey(provider)
  setState(({ entries: { [provider]: _, ...entries } }) => ({ entries }))
}
