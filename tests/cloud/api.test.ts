import { afterEach, expect, it, vi } from 'vitest'
import { getAccount } from '../../src/cloud/api'

afterEach(() => { vi.unstubAllGlobals() })
const answerWith = (answer: () => Promise<Response>) => vi.stubGlobal('fetch', vi.fn(answer))

it.each<[string, () => Promise<Response>, string]>([
  ['nobody answers', () => Promise.reject(new TypeError('Failed to fetch')), 'offline'],
  // A host without the API gives the page of the app for every address
  ['a page answers', async () => new Response('<!doctype html>'), 'offline'],
  ['another server answers', async () => Response.json('Not here', { status: 404 }), 'offline'],
  // Cloudflare does so when the API took too much
  ['the server ends with a page of its own', async () => new Response('<title>Worker exceeded resource limits</title>', { status: 503 }), 'internal'],
  // Error 1027, when the requests of the day are used up
  ['Cloudflare answers for the API', async () => new Response('<title>Please check back later</title>', { status: 429 }), 'resting'],
  ['there were too many requests in a minute', async () => Response.json({ error: { code: 'too-many', message: '' } }, { status: 429 }), 'too-many'],
  ['the API refuses', async () => Response.json({ error: { code: 'blocked', message: '' } }, { status: 403 }), 'blocked'],
])('says what is wrong when %s', async (_, answer, code) => {
  answerWith(answer)
  await expect(getAccount('token')).rejects.toMatchObject({ code, message: expect.stringMatching(/\w+\./) })
})

it('sends the token as a header and never in the address', async () => {
  answerWith(async () => Response.json({ name: 'Ada' }))
  expect(await getAccount('secret')).toEqual({ name: 'Ada' })
  expect(fetch).toHaveBeenCalledWith('/api/account', expect.objectContaining({ headers: { Authorization: 'Bearer secret' } }))
})
