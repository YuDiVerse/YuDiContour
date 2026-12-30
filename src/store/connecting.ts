import { create } from 'zustand'
import { answerRequest, ApiProblem, endConnection, getConnectionRequest, listConnections, type Connection, type ConnectionRequest } from '../cloud/api'
import type { Person } from '../cloud/firebase'

/** The apps that may use the boards of the account: the question of a new one, and the list. */

type Question =
  | { name: 'loading' }
  | { name: 'asking'; request: ConnectionRequest }
  /** `back`: where the app gets to know it. The user decides whether to go there. */
  | { name: 'failed'; text: string; back?: string }
  /** The browser is on its way to the app. */
  | { name: 'answered'; isAllowed: boolean }

interface ConnectingState {
  question: Question
  /** Null while we do not know them. */
  connections: Connection[] | null
  /** Whose they are. Somebody else can sign in on the same page. */
  owner: string | null
  readAt: number
}

export const useConnecting = create<ConnectingState>(() => ({ question: { name: 'loading' }, connections: null, owner: null, readAt: 0 }))
const ask = (question: Question) => useConnecting.setState({ question })

async function tokenOf(person: Person): Promise<string> {
  const firebase = await import('../cloud/firebase')
  return firebase.tokenOf(person)
}

/** An address that opens something, and does not run anything here. The server has checked it already. */
const isPlace = (address: string) => /^https?:\/\//.test(address)

function failed(error: unknown) {
  if (!(error instanceof ApiProblem)) console.error('[connecting]', error)
  const back = error instanceof ApiProblem ? error.back : undefined
  ask({ name: 'failed', text: error instanceof ApiProblem ? error.message : 'Something went wrong. Try again.', ...back !== undefined && isPlace(back) && { back } })
}

/** The question stands in the address, where the app has put it. */
const questionNow = () => location.search.slice(1)

export async function readQuestion(person: Person): Promise<void> {
  ask({ name: 'loading' })
  try {
    ask({ name: 'asking', request: await getConnectionRequest(await tokenOf(person), questionNow()) })
  } catch (error) {
    failed(error)
  }
}

export async function answerQuestion(person: Person, isAllowed: boolean, canWrite: boolean): Promise<void> {
  try {
    const goTo = await answerRequest(await tokenOf(person), questionNow(), { isAllowed, canWrite })
    if (!isPlace(goTo)) throw new Error('The server gave an address that cannot be opened')
    ask({ name: 'answered', isAllowed })
    // KV takes one write a second for each key, and a program on this computer asks for its token at once
    if (isAllowed) await new Promise(done => setTimeout(done, 1100))
    location.assign(goTo)
  } catch (error) {
    failed(error)
  }
}

export async function readConnections(person: Person): Promise<void> {
  const { uid } = person
  if (useConnecting.getState().owner !== uid) useConnecting.setState({ connections: null, owner: uid })
  const connections = await listConnections(await tokenOf(person))
  if (useConnecting.getState().owner === uid) useConnecting.setState({ connections, readAt: Date.now() })
}

/** Another device can have done it already, and then the list only has to be read again. */
export async function disconnectApp(person: Person, id: string): Promise<void> {
  await endConnection(await tokenOf(person), id).catch((error: unknown) => {
    if (!(error instanceof ApiProblem) || error.code !== 'not-found') throw error
  })
  await readConnections(person)
}
