import { create } from 'zustand'
import { ApiProblem, getToReview, type ToReview } from '../cloud/api'

/** What only administrators see. Everybody can open the page, and only the server decides who gets something on it. */

type AdminStep = { name: 'loading' } | { name: 'nothing' } | { name: 'failed'; text: string } | { name: 'ready'; review: ToReview }

export const useAdmin = create<{ step: AdminStep }>(() => ({ step: { name: 'loading' } }))
const show = (step: AdminStep) => useAdmin.setState({ step })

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
    show(error instanceof ApiProblem && NOTHING.has(error.code) ? { name: 'nothing' } : { name: 'failed', text: error instanceof Error ? error.message : 'Something went wrong.' })
  }
}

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
