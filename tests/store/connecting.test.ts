import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Person } from '../../src/cloud/firebase'
import { answerQuestion, disconnectApp, readConnections, readQuestion, useConnecting } from '../../src/store/connecting'

vi.mock('../../src/cloud/firebase', () => ({ tokenOf: () => Promise.resolve('token') }))

const person = { uid: 'ada' } as Person
const answers = vi.fn<(path: string, method: string) => Response>()
const refusal = (code: string, status: number, extra: object = {}) => Response.json({ error: { code, ...extra } }, { status })
const question = () => useConnecting.getState().question

beforeEach(() => {
  history.replaceState(null, '', '/authorize?client_id=app&state=st%26te')
  vi.stubGlobal('fetch', (path: string, init?: RequestInit) => Promise.resolve(answers(path, init?.method ?? 'GET')))
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); answers.mockReset() })

it('asks the server about exactly what the app has sent', async () => {
  const request = { name: 'Claude', domain: 'claude.ai', host: 'claude.ai', isLocal: false, wantsToWrite: true }
  answers.mockReturnValue(Response.json(request))
  await readQuestion(person)
  expect(answers.mock.calls[0][0]).toMatch(/\/request\?client_id=app&state=st%26te$/)
  expect(question()).toEqual({ name: 'asking', request })
})

it('offers the way back to the app only when it is the address of a page', async () => {
  answers.mockReturnValue(refusal('app-mistake', 400, { back: 'https://app.example/callback?error=x' }))
  await readQuestion(person)
  expect(question()).toMatchObject({ name: 'failed', back: 'https://app.example/callback?error=x' })
  answers.mockReturnValue(refusal('app-mistake', 400, { back: 'javascript:alert(1)' }))
  await readQuestion(person)
  expect(question()).toMatchObject({ name: 'failed' })
  expect(question()).not.toHaveProperty('back')
})

it('does not open an address that would run something', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  answers.mockReturnValue(Response.json({ goTo: 'javascript:alert(1)' }))
  await answerQuestion(person, true, true)
  expect(question()).toMatchObject({ name: 'failed' })
})

it('never shows the apps of somebody who was here before', async () => {
  answers.mockReturnValue(Response.json({ connections: [{ id: 'one' }] }))
  await readConnections(person)
  expect(useConnecting.getState()).toMatchObject({ owner: 'ada', connections: [{ id: 'one' }] })
  answers.mockReturnValue(refusal('too-many-requests', 429))
  await expect(readConnections({ uid: 'eve' } as Person)).rejects.toThrow()
  expect(useConnecting.getState()).toMatchObject({ owner: 'eve', connections: null })
})

it('reads the list again when another device has disconnected the app already', async () => {
  answers.mockImplementation((_, method) => (method === 'DELETE' ? refusal('not-found', 404) : Response.json({ connections: [] })))
  await disconnectApp(person, 'one')
  expect(useConnecting.getState().connections).toEqual([])
})
