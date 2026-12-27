import { create } from 'zustand'
import { ApiProblem, getStatus, getStorage, getToReview, type Status, type Storage, type ToReview } from '../cloud/api'

/** What only administrators see. Everybody can open the page, and only the server decides who gets something on it. */

type AdminStep = { name: 'loading' } | { name: 'nothing' } | { name: 'failed'; text: string } | { name: 'ready'; review: ToReview }

export const useAdmin = create<{ step: AdminStep; storage: Storage | { problem: string } | null }>(() => ({ step: { name: 'loading' }, storage: null }))
const show = (step: AdminStep) => useAdmin.setState({ step })

const textOf = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong.')

async function tokenNow(): Promise<string | null> {
  const firebase = await import('../cloud/firebase')
  const person = await firebase.whoIsThere()
  return person && firebase.tokenOf(person)
}

/** For somebody who is no administrator the answer is the same as for an address that does not exist. */
const NOTHING = new Set(['not-found', 'signed-out', 'no-account', 'blocked'])

export async function openAdmin(): Promise<void> {
  try {
    const token = await tokenNow()
    show(token === null ? { name: 'nothing' } : { name: 'ready', review: await getToReview(token) })
  } catch (error) {
    if (!(error instanceof ApiProblem)) console.error('[administration]', error)
    show(error instanceof ApiProblem && NOTHING.has(error.code) ? { name: 'nothing' } : { name: 'failed', text: textOf(error) })
  }
}

async function read<T>(question: (token: string) => Promise<T>): Promise<T> {
  const token = await tokenNow()
  if (token === null) throw new ApiProblem('signed-out')
  return question(token)
}

/** How much room is left. The page shows it by itself. */
export async function openStorage(): Promise<void> {
  useAdmin.setState({ storage: null })
  try {
    useAdmin.setState({ storage: await read(getStorage) })
  } catch (error) {
    console.error('[storage]', error)
    useAdmin.setState({ storage: { problem: textOf(error) } })
  }
}

/** What was used today. It reads much, so it only comes when somebody asks. */
export const readStatus = (): Promise<Status> => read(getStatus)

/** Does it, and shows how things are after that, also when it did not work. */
export async function decide(work: (token: string) => Promise<unknown>): Promise<void> {
  const token = await tokenNow()
  if (token === null) return show({ name: 'nothing' })
  try {
    await work(token)
  } catch (error) {
    if (!(error instanceof ApiProblem) || error.code !== 'not-found') throw error
    await openAdmin()
    throw new Error('Nothing was done, because this has changed since you looked at it. Look at it again.', { cause: error })
  }
  await openAdmin()
}
