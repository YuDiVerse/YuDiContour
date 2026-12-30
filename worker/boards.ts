import { Hono, type Context } from 'hono'
import { LARGEST_CONTENT, unpackContent } from '../src/core/board/content'
import { LIMITS } from '../src/core/board/limits'
import { LARGEST_PICTURE, splitPictures } from '../src/core/board/pictureFile'
import { LARGEST_SHARE } from '../src/core/board/shareFile'
import type { Env } from './app'
import { removeOldCopies } from './backup'
import { workOfSave } from './budget'
import { bodyOf, nameOf } from './request'
import { Problem } from './errors'
import type { Bindings } from './platform/bindings'
import { cleanConnections } from './platform/connections'
import {
  cleanTrash, createBoard, findBoard, listBoards, listVersions, markPicture, moveBoard, oldTrash, openBoard, readContent, removeBoard, restoreBoard, saveBoard, trashBoard, type BoardRow,
} from './platform/boards'
import { readPicture, removePictures, storePicture } from './platform/pictures'
import { removeAllShared } from './platform/sharedFiles'
import { sharesOf } from './platform/shares'
import { cleanTables, hashesOf, missingTables, roomFor } from './platform/tables'
import { addShareRoutes } from './shares'

/**
 * The boards of an account, below `/api/boards`. The owner always is the user of the token, so a board of
 * somebody else is one that does not exist.
 */

const LARGEST_BODY = 4096
const ID = /^[A-Za-z0-9_-]{1,64}$/

/** How many bytes a request may have. */
export function limitOf(method: string, path: string): number {
  // A tool can bring the code of many frames
  if (path === '/mcp') return LARGEST_CONTENT
  if (method === 'PUT' && path.startsWith('/api/data/')) return LIMITS.dataBytes
  if (method !== 'PUT' || !path.startsWith('/api/boards/')) return LARGEST_BODY
  return path.endsWith('/picture') ? LARGEST_PICTURE : path.endsWith('/share') ? LARGEST_SHARE : LARGEST_CONTENT
}

function numberOf(value: string | undefined): number {
  if (value === undefined || !/^\d{1,9}$/.test(value)) throw new Problem('bad-request')
  return Number(value)
}

function idOf(value: string | undefined): string {
  if (value === undefined || !ID.test(value)) throw new Problem('bad-request')
  return value
}

/** Bytes, and what we know about them in a header. A browser never shows them as a page. */
const bytesAnswer = (context: Context<Env>, bytes: ArrayBuffer | Uint8Array<ArrayBuffer>, row?: BoardRow) =>
  context.body(bytes as ArrayBuffer, 200, { 'Content-Type': 'application/octet-stream', ...row && aboutOf(row) })
const aboutOf = ({ version, updatedAt, deletedAt }: BoardRow) => ({ 'X-Board': JSON.stringify({ version, updatedAt, deletedAt }) })

const orMissing = <T>(found: T | null): T => {
  if (found === null) throw new Problem('not-found')
  return found
}

export function boardRoutes() {
  const app = new Hono<Env>()

  app.get('/', async context => {
    const { id, maxBoards } = context.get('user')
    const { DB, LIST_LIMIT } = context.env
    // Each page reads up to 150 rows
    if (!(await LIST_LIMIT.limit({ key: id })).success) throw new Problem('too-many')
    const after = context.req.query('after')
    const page = await listBoards(DB, id, after === undefined ? '' : idOf(after))
    // All of them with the first page, because there are few
    return context.json({ account: { id, maxBoards }, ...page, ...after === undefined && { shares: await sharesOf(DB, id) } })
  })

  app.use('/:id/*', async (context, next) => {
    idOf(context.req.param('id'))
    await next()
  })

  app.get('/:id', async context => {
    const [db, owner, id] = placeOf(context)
    const { row, content } = orMissing(await openBoard(db, owner, id))
    return bytesAnswer(context, content, row)
  })

  // Makes a board when it is based on version 0. Asking twice does no harm: the second time is a conflict with the same session.
  // `without`: tables that the browser cannot send. Without it, no board gets here before its data
  app.put('/:id', async context => {
    const [db, owner, id] = placeOf(context)
    const base = numberOf(context.req.query('base'))
    const session = idOf(context.req.query('session'))
    const bytes = new Uint8Array(await context.req.arrayBuffer())
    // A board can have the id `share`, and then the limit for all requests is that of a shared one
    if (bytes.length > LARGEST_CONTENT) throw new Problem('too-large')
    const read = await unpackContent(bytes)
    if (!read.ok || read.content.board.id !== id) throw new Problem('bad-request')
    const data = hashesOf(read.content.board)
    const without = (context.req.query('without') ?? '').split(',')
    const hashes = (await missingTables(db, owner, data)).filter(hash => !without.includes(hash))
    if (hashes.length > 0) throw new Problem('data-missing', { missing: { hashes, room: await roomFor(db, context.env.PICTURES, owner, read.content.board, hashes, Date.now()) } })
    const save = { id, session, title: read.content.board.settings.name, content: bytes, data, now: Date.now() }
    if (base === 0) {
      const made = await createBoard(db, owner, context.get('user').maxBoards, save)
      if (made) {
        context.set('work', workOfSave(made.version, data.length))
        return context.json(made, 201)
      }
    }
    const present = await findBoard(db, owner, id)
    if (!present) throw new Problem(base === 0 ? 'full' : 'not-found')
    if (present.deletedAt !== null) throw new Problem('in-trash')
    const saved = present.version === base ? await saveBoard(db, owner, present, save) : null
    if (saved) {
      context.set('work', workOfSave(saved.version, data.length))
      return context.json(saved)
    }
    // Somebody else was faster, also when that was a moment ago
    const { version, session: last } = present.version === base ? orMissing(await findBoard(db, owner, id)) : present
    throw new Problem('conflict', { present: { version, session: last } })
  })

  // To another folder, into the trash and out of it. None of it is a new version
  app.patch('/:id', async context => {
    const [db, owner, id] = placeOf(context)
    const { folder, isDeleted } = await bodyOf(context)
    if ((folder === undefined) === (isDeleted === undefined)) throw new Problem('bad-request')
    if (folder !== undefined) return context.json(orMissing(await moveBoard(db, owner, id, folder === '' ? '' : nameOf(folder))))
    if (typeof isDeleted !== 'boolean') throw new Problem('bad-request')
    if (isDeleted) return context.json(orMissing(await trashBoard(db, owner, id, Date.now())))
    const restored = await restoreBoard(db, owner, id, context.get('user').maxBoards)
    if (restored) return context.json(restored)
    orMissing(await findBoard(db, owner, id))
    throw new Problem('full')
  })

  // For ever, and only from the trash
  app.delete('/:id', async context => {
    const [db, owner, id] = placeOf(context)
    if (orMissing(await findBoard(db, owner, id)).deletedAt === null) throw new Problem('bad-request')
    // The files first. Without its row nobody would find them any more
    await removePictures(context.env.PICTURES, [{ owner, id }])
    await removeAllShared(context.env.PICTURES, owner, id)
    if (!await removeBoard(db, owner, id)) throw new Problem('not-found')
    return context.json({ isDeleted: true })
  })

  app.get('/:id/versions', async context => {
    const [db, owner, id] = placeOf(context)
    const { contentVersion } = orMissing(await findBoard(db, owner, id))
    return context.json({ versions: await listVersions(db, owner, id, contentVersion) })
  })

  app.get('/:id/versions/:version', async context => {
    const [db, owner, id] = placeOf(context)
    return bytesAnswer(context, orMissing(await readContent(db, owner, id, numberOf(context.req.param('version')))))
  })

  app.get('/:id/picture', async context => {
    const [db, owner, id] = placeOf(context)
    orMissing(await findBoard(db, owner, id))
    return bytesAnswer(context, orMissing(await readPicture(context.env.PICTURES, owner, id)))
  })

  app.put('/:id/picture', async context => {
    const [db, owner, id] = placeOf(context)
    const bytes = await context.req.arrayBuffer()
    if (!splitPictures(new Uint8Array(bytes))) throw new Problem('bad-request')
    orMissing(await findBoard(db, owner, id))
    await storePicture(context.env.PICTURES, owner, id, bytes)
    const row = await markPicture(db, owner, id, Date.now())
    // The board was deleted meanwhile, so nobody would ever delete its picture
    if (!row) await removePictures(context.env.PICTURES, [{ owner, id }])
    return context.json(orMissing(row))
  })

  addShareRoutes(app)
  return app
}

const placeOf = (context: Context<Env>) => [context.env.DB, context.get('user').id, context.req.param('id')!] as const

/** Of one day. More wait for the next one. */
const MOST_CLEANED = 500

/** Removes what was in the trash for 30 days, data that no board uses, and the connections of apps that can never come back. */
export async function clean({ DB, PICTURES, BACKUPS }: Bindings, now: number): Promise<number> {
  await removeOldCopies(BACKUPS, now)
  await cleanConnections(DB, now)
  await cleanTables(DB, PICTURES, now)
  const old = await oldTrash(DB, now, MOST_CLEANED)
  if (old.length === 0) return 0
  await removePictures(PICTURES, old)
  for (const { owner, id } of old.filter(({ isShared }) => isShared === 1)) await removeAllShared(PICTURES, owner, id)
  await cleanTrash(DB, now, old)
  return old.length
}
