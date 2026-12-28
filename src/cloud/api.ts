import type { ConnectionRequest } from '../../worker/connections'
import type { ProblemCode } from '../../worker/errors'
import type { BoardRow } from '../../worker/platform/boards'
import type { Status, Storage } from '../../worker/admin'
import type { UsedName } from '../../worker/platform/usage'
import type { ReviewRow } from '../../worker/platform/admin'
import type { Connection } from '../../worker/platform/connections'
import type { GalleryRow, Review, ShareRow, Visibility } from '../../worker/platform/shares'
import { LIMITS } from '../core/board/limits'
import type { Reason, Subject } from '../core/board/shareFile'

/** Asks our API. It never throws anything but an `ApiProblem`, also when nobody answers. */

export interface Account { id: string; name: string; email: string | null; createdAt: number; maxBoards: number; /** Who is one stands in the settings of the server. */ isAdmin?: true }

/**
 * `offline`: no answer, or one that is not from our API.
 * `locked`: something in front of the API wants a login of its own, as the preview does. Its page cannot be shown here.
 */
export type ApiProblemCode = ProblemCode | 'offline' | 'locked'

const TEXTS: Partial<Record<ApiProblemCode, string>> = {
  offline: 'The server cannot be reached. Your boards work without it. Check your connection, or try again later.',
  'too-many': 'That were too many requests. Wait a minute and try again.',
  resting: 'The server does no more of this today. It goes on after midnight UTC. Your boards work without it.',
  'bad-request': 'The server did not accept this. A name has 1 to 60 characters.',
  'signed-out': 'You are not signed in any more. Sign in again.',
  blocked: 'This account is blocked.',
  'not-adult': 'An account is only for people who are 18 or older.',
  locked: 'The login in front of this page has ended. Reload the page to log in again. What you changed stays in this browser and is sent after that.',
  full: 'There is no room for another board in your account. Delete some boards for ever, also from the trash.',
  'not-found': 'This is not in your account any more.',
  'in-trash': 'This board is in the trash. Take it out of there first.',
  'too-large': 'This is too large for the server.',
  'data-missing': 'The data of this board is not in your account yet. Try again in a moment.',
  'no-room': 'There is no room for this data in your account. Remove data from other boards, or delete boards for ever.',
  'too-many-shared': `An account can share ${LIMITS.sharedBoards} boards at a time, and yours does already. Make another one private first.`,
  hidden: 'An administrator has hidden this board, so you cannot change how it is shared.',
  'app-unknown': 'We could not check which app this is, so it cannot be connected. Go back to the app and try again. If it does not work, the app does not support this way to connect.',
  'app-mistake': 'The app asked in a way that does not work here. Go back to it and start again.',
  'too-many-connections': 'Your account made too many connections today. Try again tomorrow.',
  unavailable: 'The server could not reach the sign-in service. Try again in a moment.',
}

export class ApiProblem extends Error {
  // See `isApiProblem`
  override readonly name = 'ApiProblem'
  readonly code: ApiProblemCode
  /** After a conflict: what the server has. */
  readonly present?: { version: number; session: string }
  /** The tables that the server needs before the board, and how many bytes it has room for. */
  readonly missing?: { hashes: string[]; room: number }
  /** Where an app gets to know that it cannot be connected. */
  readonly back?: string
  constructor(code: ApiProblemCode, { present, missing, back }: Pick<ApiProblem, 'present' | 'missing' | 'back'> = {}) {
    super(TEXTS[code] ?? 'Something went wrong on the server. Try again later.')
    this.code = code
    this.present = present
    this.missing = missing
    this.back = back
  }
}

const TIMEOUT_MS = 15_000
/** A shared board can have several megabytes. */
const LARGE_MS = 120_000

/** `token`: null for what everybody may ask. */
async function send<T>(method: string, path: string, token: string | null, body: object | Bytes | undefined, read: (answer: Response) => Promise<T>, timeout = TIMEOUT_MS): Promise<T> {
  let answer: Response
  let data: unknown
  try {
    answer = await fetch(`/api${path}`, {
      method, signal: AbortSignal.timeout(timeout), body: body instanceof Uint8Array ? body : body && JSON.stringify(body),
      headers: { ...token !== null && { Authorization: `Bearer ${token}` }, ...body && { 'Content-Type': body instanceof Uint8Array ? 'application/octet-stream' : 'application/json' } },
      // Our API never leads to another address, so only a login in front of it does
      redirect: 'manual',
    })
    if (answer.ok) return await read(answer)
    // Cloudflare ends a request that takes too much with a page of its own
    data = answer.type === 'opaqueredirect' ? null : await answer.json().catch((error: unknown) => { if (answer.status < 500 && answer.status !== 429) throw error })
  } catch {
    throw new ApiProblem('offline')
  }
  if (answer.type === 'opaqueredirect') throw new ApiProblem('locked')
  const { code, ...more } = (data as { error?: { code?: ProblemCode } & Pick<ApiProblem, 'present' | 'missing' | 'back'> } | null)?.error ?? {}
  // With so many requests in one day Cloudflare does not ask our API any more, and answers itself
  throw new ApiProblem(code ?? (answer.status === 429 ? 'resting' : answer.status < 500 ? 'offline' : 'internal'), more)
}

type Bytes = Uint8Array<ArrayBuffer>
const ask = <T>(method: string, path: string, token: string | null, body?: object | Bytes) => send(method, path, token, body, answer => answer.json() as Promise<T>)
const bytesOf = async (answer: Response): Promise<Bytes> => new Uint8Array(await answer.arrayBuffer())

export const getAccount = (token: string) => ask<Account>('GET', '/account', token)
export const createAccount = (token: string, name: string, isAdult: boolean) => ask<Account>('POST', '/account', token, { name, isAdult })
export const renameAccount = (token: string, name: string) => ask<Account>('PATCH', '/account', token, { name })
export const getAccountData = (token: string) => ask<object>('GET', '/account/data', token)
/** What opens the keys for AI providers in this browser, together with a secret of the browser itself. `id`: of the account. */
export const getKeySecret = (token: string) => ask<{ id: string; secret: string }>('GET', '/account/secret', token)
/** `id`: of the account that is gone, or null when there was none. */
export const deleteAccount = (token: string) => ask<{ id: string | null }>('DELETE', '/account', token)

// The boards of the account. What the parts mean is in worker/boards.ts

export type CloudBoard = BoardRow
export interface BoardPage { account: { id: string; maxBoards: number }; boards: CloudBoard[]; next: string | null; /** Only with the first page */ shares?: ShareRow[] }
export interface Version { version: number; savedAt: number }

export const listBoards = (token: string, after: string | null) => ask<BoardPage>('GET', `/boards${after === null ? '' : `?after=${after}`}`, token)
export const getBoard = (token: string, id: string) => send('GET', `/boards/${id}`, token, undefined, async answer => ({
  about: JSON.parse(answer.headers.get('X-Board')!) as Pick<CloudBoard, 'version' | 'updatedAt' | 'deletedAt'>, content: await bytesOf(answer),
}))
/** Based on version 0 it makes a new board. `without`: the hashes of tables that cannot be sent. */
export const saveBoard = (token: string, id: string, base: number, session: string, content: Bytes, without: readonly string[]) =>
  ask<CloudBoard>('PUT', `/boards/${id}?base=${base}&session=${session}${without.length > 0 ? `&without=${without.join(',')}` : ''}`, token, content)
/** A table of data. It goes there before the board that uses it. */
export const saveTable = (token: string, hash: string, bytes: Bytes) => send('PUT', `/data/${hash}`, token, bytes, answer => answer.json() as Promise<object>, LARGE_MS)
export const getTable = (token: string, hash: string) => send('GET', `/data/${hash}`, token, undefined, bytesOf, LARGE_MS)
export const changeBoard = (token: string, id: string, change: { folder: string } | { isDeleted: boolean }) => ask<CloudBoard>('PATCH', `/boards/${id}`, token, change)
export const deleteBoard = (token: string, id: string) => ask<object>('DELETE', `/boards/${id}`, token)
export const listVersions = async (token: string, id: string) => (await ask<{ versions: Version[] }>('GET', `/boards/${id}/versions`, token)).versions
export const getVersion = (token: string, id: string, version: number) => send('GET', `/boards/${id}/versions/${version}`, token, undefined, bytesOf)
export const getPicture = (token: string, id: string) => send('GET', `/boards/${id}/picture`, token, undefined, bytesOf)
export const savePicture = (token: string, id: string, pictures: Bytes) => ask<CloudBoard>('PUT', `/boards/${id}/picture`, token, pictures)

// The apps that may use the boards. What the parts mean is in worker/connections.ts

export type { Connection, ConnectionRequest }
export const listConnections = async (token: string) => (await ask<{ connections: Connection[] }>('GET', '/connections', token)).connections
export const endConnection = (token: string, id: string) => ask<object>('DELETE', `/connections/${id}`, token)
/** `query`: what the app put into the address. */
export const getConnectionRequest = (token: string, query: string) => ask<ConnectionRequest>('GET', `/connections/request?${query}`, token)
/** Gives back where the browser goes with the answer. */
export const answerRequest = async (token: string, query: string, answer: { isAllowed: boolean; canWrite: boolean }) =>
  (await ask<{ goTo: string }>('POST', '/connections', token, { query, ...answer })).goTo

// How a board of the account is shared. What the parts mean is in worker/shares.ts

export type { ShareRow, Visibility }
export interface ShareText { visibility: Visibility; about: string; subject: Subject; /** See `markOf` */ mark: string }

/** Shares a board, or puts this in place of what others see of it. `file`: see `joinShare`. */
export const putShare = (token: string, id: string, text: ShareText, file: Bytes) =>
  send('PUT', `/boards/${id}/share?${new URLSearchParams({ ...text })}`, token, file, answer => answer.json() as Promise<ShareRow>, LARGE_MS)
export const changeShare = (token: string, id: string, change: { visibility: Visibility } | { isNewLink: true }) => ask<ShareRow>('PATCH', `/boards/${id}/share`, token, change)
export const endShare = (token: string, id: string) => ask<object>('DELETE', `/boards/${id}/share`, token)

// Shared boards, for everybody. What the parts mean is in worker/public.ts

/** See `splitShown`. */
export const getShown = (link: string) => send('GET', `/public/boards/${link}`, null, undefined, bytesOf, LARGE_MS)
/** The tables of a shared board, see `ShareFile`. */
export const getShownData = (link: string) => send('GET', `/public/boards/${link}/data`, null, undefined, bytesOf, LARGE_MS)
export const reportBoard = (link: string, reason: Reason, text: string) => ask<object>('POST', `/public/boards/${link}/report`, null, { reason, text })
export type { GalleryRow }
/** `after`: the `next` of the answer before. */
export const listGallery = (subject: Subject | null, words: string, after: string | null) =>
  ask<{ boards: GalleryRow[]; next: string | null }>('GET', `/public/boards?${new URLSearchParams({ ...subject && { subject }, ...words && { q: words }, ...after !== null && { after } })}`, null)
export const shownPicture = (link: string, part: 'light' | 'dark' | 'card') => `/api/public/boards/${link}/${part}`

// For the administrators. What the parts mean is in worker/admin.ts

export type { ReviewRow, Status, Storage, UsedName }
export interface ToReview { isPublicOff: boolean; boards: ReviewRow[]; blocked: { id: string; name: string; blockedAt: number }[] }

export const getToReview = (token: string) => ask<ToReview>('GET', '/admin', token)
export const getStorage = (token: string) => ask<Storage>('GET', '/admin/storage', token)
export const getStatus = (token: string) => ask<Status>('GET', '/admin/status', token)
export const reviewBoard = (token: string, link: string, review: Review, files: string) => ask<object>('PATCH', `/admin/boards/${link}`, token, { review, files })
export const dropReports = (token: string, link: string) => ask<object>('DELETE', `/admin/boards/${link}/reports`, token)
export const blockAccount = (token: string, id: string, isBlocked: boolean) => ask<object>('PATCH', `/admin/accounts/${id}`, token, { isBlocked })
export const turnPublicOff = (token: string, isPublicOff: boolean) => ask<object>('PATCH', '/admin', token, { isPublicOff })
