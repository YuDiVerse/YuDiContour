import { afterAll, beforeAll, beforeEach, vi } from 'vitest'
import { newBoard } from '../../src/core/board/create'
import { packContent, unpackContent, type Content } from '../../src/core/board/content'
import { joinPictures } from '../../src/core/board/pictureFile'
import { joinShare } from '../../src/core/board/shareFile'
import { packScenes } from '../../src/core/board/snapshot'
import { jpeg, webpOf } from '../core/board/images'
import { frame } from '../core/board/helpers'
import { startServer, type Server } from './server'
import { webp } from './webp'

/** Two users with accounts, Ada and Eve, an administrator, Root, and what they ask the API about boards. Every test starts without boards. */

export let server: Server
const tokens = new Map<string, string>()
beforeAll(async () => {
  server = await startServer()
  for (const name of ['ada', 'eve', 'root']) tokens.set(name, await server.tokenOf(name))
}, 60_000)
afterAll(() => server?.stop())

beforeEach(async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({})))
  await server.db.exec('DELETE FROM users')
  await server.db.exec('DELETE FROM switches')
  Object.assign(server.limits, { visitor: true, user: true, report: true })
  const { objects } = await server.pictures.list()
  if (objects.length > 0) await server.pictures.delete(objects.map(({ key }) => key))
  for (const name of tokens.keys()) await call(name, 'POST', '/api/account', JSON.stringify({ isAdult: true, name }))
  return () => { vi.unstubAllGlobals() }
})

export async function call(who: string | null, method: string, path: string, body?: string | Uint8Array<ArrayBuffer>, headers: Record<string, string> = {}) {
  const answer = await server.fetch(new Request(`https://contour.test${path}`, { method, body, headers: { ...headers, ...who !== null && { Authorization: `Bearer ${tokens.get(who)}` } } }))
  const bytes = new Uint8Array(await answer.arrayBuffer())
  const isJson = answer.headers.get('Content-Type')?.startsWith('application/json')
  const data: Record<string, never> & { error?: { code: string; present?: object } } = isJson ? JSON.parse(new TextDecoder().decode(bytes)) : {}
  return { status: answer.status, data, bytes, headers: answer.headers }
}

export const contentOf = (id: string, code: string, name = 'My board'): Content => ({ board: { ...newBoard(id, name), frames: [frame('a', null, { code })] }, finished: ['a'], foreign: [] })
/** The version of each board after it was made. */
const firsts = new Map<string, number>()
/** `base`: 0 makes a board, 1 is its first version, and 2 the one after that. The answer counts in the same way. */
export async function put(who: string | null, id: string, base: number, session: string, code: string, name?: string) {
  const before = (firsts.get(`${who}/${id}`) ?? 1) - 1
  const answer = await call(who, 'PUT', `/api/boards/${id}?base=${base && before + base}&session=${session}`, await packContent(contentOf(id, code, name)))
  const { version } = answer.data as { version?: number }
  if (answer.status === 201) firsts.set(`${who}/${id}`, version!)
  const present = answer.data.error?.present as { version: number } | undefined
  return { ...answer, count: (version ?? present?.version ?? 0) - firsts.get(`${who}/${id}`)! + 1 }
}
export const patch = (who: string | null, id: string, change: object) => call(who, 'PATCH', `/api/boards/${id}`, JSON.stringify(change))
export const list = async (who = 'ada') => (await call(who, 'GET', '/api/boards')).data as unknown as { account: { maxBoards: number }; boards: { id: string; title: string; folder: string; version: number; deletedAt: number | null }[]; next: string | null }
export async function codeIn(bytes: Uint8Array<ArrayBuffer>) {
  const read = await unpackContent(bytes)
  return read.ok ? read.content.board.frames[0].code : read.problems
}
export const codeOf = async (id: string) => codeIn((await call('ada', 'GET', `/api/boards/${id}`)).bytes)
export const versionsOf = async (id: string) => (await call('ada', 'GET', `/api/boards/${id}/versions`)).data.versions as unknown as { version: number; savedAt: number }[]

export const picture = () => joinPictures(webp(), webp(40))

/** What the browser of the owner sends to share a board. */
export const shareOf = async (code: string, name?: string) => joinShare({
  content: await packContent(contentOf('shared', code, name)), scenes: (await packScenes({ a: [{ type: 'vector', color: '#ff0000', start: [0, 0], end: [1, 1] }] }))!,
  light: webpOf(960, 600), dark: webpOf(960, 599), card: jpeg(1200, 630),
})
export const MARK = 'a'.repeat(64)
export const askFor = (visibility: string, about = '', subject = 'Calculus') => `?${new URLSearchParams({ visibility, about, subject, mark: MARK })}`
interface Share { link: string; visibility: string; review: string; about: string; subject: string; mark: string }
/** Makes a board and shares it. */
export async function share(who: string, id: string, visibility = 'link', name = 'My board', about = ''): Promise<Share> {
  await put(who, id, 0, 's', 'code', name)
  return (await call(who, 'PUT', `/api/boards/${id}/share${askFor(visibility, about)}`, await shareOf('code', name))).data as unknown as Share
}
