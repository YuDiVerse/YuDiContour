import { test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { markOf, packContent } from '../src/core/board/content'
import type { Scene } from '../src/core/board/scene'
import type { Board, Coordinates } from '../src/core/board/schema'
import { joinShare, type ShareFile } from '../src/core/board/shareFile'
import { packScenes, type Scenes, type SharedFilm } from '../src/core/board/snapshot'
import type { ShareRow } from '../worker/platform/shares'
import { jpeg } from '../tests/core/board/images'

/**
 * Shares boards without the app, as an attacker would: whatever the API takes. The pictures are real ones of an example,
 * because the browser shows them.
 */

const picture = (theme: 'light' | 'dark') => new Uint8Array(readFileSync(new URL(`../public/pictures/examples/ripple-${theme}.webp`, import.meta.url)))

export interface SharedFrame { id?: string; name?: string; mode?: '2d' | '3d'; code?: string; parameters?: object[]; scene?: Scene | SharedFilm; x?: number; coordinates?: Coordinates }

export const sharedBoard = (name: string, frames: SharedFrame[], extra: object = {}): { board: Board; scenes: Scenes } => ({
  board: {
    format: 'yudimath-board', version: 3, id: 'shared', settings: { name, gridStep: 1 }, view: { x: 0, y: 0, zoom: 50 },
    frames: frames.map(({ id = '', name: title, mode = '2d', code = '', parameters = [], x, coordinates }, index) => ({
      id: id || `frame${index}`, ...title && { name: title }, parentId: null, mode, origin: [x ?? 12 * index, 0, 0], basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
      bounds: { x: (x ?? 12 * index) - 5, y: -4, width: 10, height: 8 }, gridStep: 1, view: { x: 0, y: 0, zoom: 1 },
      camera: { position: [12, 7, 8], target: [0, 0, 0] }, code, parameters, ...coordinates && { coordinates },
    })),
    ...extra,
  } as Board,
  scenes: Object.fromEntries(frames.map(({ id = '', scene = [] }, index) => [id || `frame${index}`, scene])),
})

/** The administrator of the emulator, see `worker/local.ts`. */
export const ADMIN = 'admin@example.com'

export class Owner {
  private readonly origin: string
  private readonly token: string
  private constructor(origin: string, token: string) { this.origin = origin; this.token = token }

  /** A new account, or the one that this address has already. */
  static async signIn(email: string): Promise<Owner> {
    const origin = test.info().project.use.baseURL!
    const emulator = `http://127.0.0.1:${Number(new URL(origin).port) + 3}`
    const answer = await fetch(`${emulator}/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo-key`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestUri: 'http://localhost', returnSecureToken: true, postBody: `providerId=google.com&id_token=${encodeURIComponent(JSON.stringify({ sub: email, email, email_verified: true }))}` }),
    })
    const { idToken } = await answer.json() as { idToken: string }
    const owner = new Owner(origin, idToken)
    // Two tests can do this at the same time, and one of them is too late
    if (!(await owner.ask('GET', '/account')).ok) await owner.ask('POST', '/account', { name: 'Eve', isAdult: true })
    await owner.must('GET', '/account')
    return owner
  }

  ask(method: string, path: string, body?: object | Uint8Array<ArrayBuffer>): Promise<Response> {
    return fetch(`${this.origin}/api${path}`, {
      method, body: body instanceof Uint8Array ? body : body && JSON.stringify(body),
      headers: { Authorization: `Bearer ${this.token}`, ...body && { 'Content-Type': body instanceof Uint8Array ? 'application/octet-stream' : 'application/json' } },
    })
  }

  async must<T>(method: string, path: string, body?: object | Uint8Array<ArrayBuffer>): Promise<T> {
    const answer = await this.ask(method, path, body)
    if (!answer.ok) throw new Error(`${method} ${path}: ${answer.status} ${await answer.text()}`)
    return answer.json() as Promise<T>
  }

  /** Shares it with everybody, and an administrator puts it into the gallery. */
  async publish(board: ReturnType<typeof sharedBoard>, text: { subject?: string; about?: string } = {}): Promise<ShareRow> {
    const share = await this.share(board, { ...text, visibility: 'public' })
    const admin = await Owner.signIn(ADMIN)
    const { boards } = await admin.must<{ boards: { link: string; files: string }[] }>('GET', '/admin')
    await admin.must('PATCH', `/admin/boards/${share.link}`, { review: 'approved', files: boards.find(({ link }) => link === share.link)!.files })
    return share
  }

  /** `raw`: puts these bytes in place of what the app would make. */
  async share({ board, scenes }: ReturnType<typeof sharedBoard>, { visibility = 'link', subject = 'Other', about = '', raw = {} }: { visibility?: 'link' | 'public'; subject?: string; about?: string; raw?: Partial<ShareFile> } = {}): Promise<ShareRow> {
    const id = randomUUID()
    await this.must('PUT', `/boards/${id}?base=0&session=${randomUUID()}`, await packContent({ board: { ...board, id }, finished: [], foreign: [] }))
    const content = await packContent({ board, finished: [], foreign: [] })
    const file = joinShare({ content, scenes: (await packScenes(scenes))!, light: picture('light'), dark: picture('dark'), card: jpeg(1200, 630), data: null, ...raw })
    const query = new URLSearchParams({ visibility, subject, about, mark: await markOf(board) })
    return this.must('PUT', `/boards/${id}/share?${query}`, file)
  }
}
