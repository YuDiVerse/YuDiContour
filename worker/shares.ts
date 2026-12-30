import type { Context, Hono } from 'hono'
import { unpackContent } from '../src/core/board/content'
import { splitParts } from '../src/core/board/parts'
import { joinShown, LONGEST_ABOUT, splitShare, SUBJECTS } from '../src/core/board/shareFile'
import type { Env } from './app'
import { WORK_OF_SHARE } from './budget'
import { Problem } from './errors'
import { findBoard } from './platform/boards'
import { removeAllShared, removeShared, storeShared } from './platform/sharedFiles'
import { endShare, findShare, isSharedFull, putShare, replaceLink, showTo, type ShareRow, type Visibility } from './platform/shares'
import { bodyOf, textOf } from './request'

/** So many times others can share the same board in the moment in which this one does. */
const TRIES = 10

/** Sharing a board, below `/api/boards/:id/share`. As with all boards, the owner is the user of the token. */

const placeOf = (context: Context<Env>) => [context.env.DB, context.get('user').id, context.req.param('id')!] as const

function visibilityOf(value: unknown): Visibility {
  if (value !== 'link' && value !== 'public') throw new Problem('bad-request')
  return value
}

/** Why a change found no share to change. */
async function whyNot(context: Context<Env>): Promise<never> {
  const [db, owner, id] = placeOf(context)
  throw new Problem((await findShare(db, owner, id))?.review === 'hidden' ? 'hidden' : 'not-found')
}

export function addShareRoutes(app: Hono<Env>): void {
  // Shares the board as it is in the request, or puts it in place of what is shared. Asking twice does no harm
  app.put('/:id/share', async context => {
    const [db, owner, board] = placeOf(context)
    const { PICTURES } = context.env
    const visibility = visibilityOf(context.req.query('visibility'))
    const about = textOf(context.req.query('about') ?? '', LONGEST_ABOUT, true)
    const subject = context.req.query('subject') ?? ''
    const mark = context.req.query('mark') ?? ''
    if (!(SUBJECTS as readonly string[]).includes(subject) || !/^[0-9a-f]{64}$/.test(mark)) throw new Problem('bad-request')
    const parts = splitShare(new Uint8Array(await context.req.arrayBuffer()))
    const read = parts && await unpackContent(parts.content)
    if (!parts || !read?.ok) throw new Problem('bad-request')
    // A board that names tables brings them. Otherwise the browser has taken the names out, so that others do not see them
    const count = read.content.board.data?.length ?? 0
    if (count > 0 ? !parts.data || !splitParts(parts.data, count) : parts.data) throw new Problem('bad-request')

    const present = await findBoard(db, owner, board)
    if (!present) throw new Problem('not-found')
    if (present.deletedAt !== null) throw new Problem('in-trash')
    let before = await findShare(db, owner, board)
    if (before?.review === 'hidden') throw new Problem('hidden')

    // The new copy first. Until the row names it, everybody sees the old one
    const files = crypto.randomUUID()
    const shown = joinShown(parts.content, parts.scenes)
    const bytes = [parts.light, parts.dark, parts.card, shown, parts.data].reduce((sum, part) => sum + (part?.length ?? 0), 0)
    const place = { owner, board, files }
    await storeShared(PICTURES, place, { light: parts.light, dark: parts.dark, card: parts.card, board: shown, data: parts.data })
    context.set('work', WORK_OF_SHARE)
    const share = { visibility, about, subject, mark, files, hasData: count > 0, bytes, title: textOf(read.content.board.settings.name, 100), now: Date.now() }
    let row: ShareRow | null = null
    try {
      // Only on top of the copy that we know, or two at the same moment would leave files that nobody ever finds
      for (let turn = 0; turn < TRIES; turn++) {
        row = await putShare(db, owner, board, share, before?.files ?? null)
        if (row) break
        const now = await findShare(db, owner, board)
        if (!now || now.files === before?.files) break
        before = now
      }
    } catch (error) {
      // The answer can be lost after the row was written, and then it names the new files. When nobody knows, they stay until the sharing ends
      const now = await findShare(db, owner, board).catch(() => undefined)
      if (now !== undefined) await removeShared(PICTURES, now?.files !== files ? place : { ...place, files: before?.files ?? 'none' })
      throw error
    }
    if (!row) await removeShared(PICTURES, place)
    if (!row) throw new Problem(await isSharedFull(db, owner, board, bytes) ? 'too-many-shared' : 'not-found')
    if (before) await removeShared(PICTURES, { ...place, files: before.files })
    return context.json(row)
  })

  app.patch('/:id/share', async context => {
    const [db, owner, board] = placeOf(context)
    const { visibility, isNewLink } = await bodyOf(context)
    if ((visibility === undefined) === (isNewLink === undefined) || (isNewLink !== undefined && isNewLink !== true)) throw new Problem('bad-request')
    const row = isNewLink ? await replaceLink(db, owner, board) : await showTo(db, owner, board, visibilityOf(visibility))
    return context.json(row ?? await whyNot(context))
  })

  // The row goes first, and with it the way to the files. Asking again removes what is left of them
  app.delete('/:id/share', async context => {
    const [db, owner, board] = placeOf(context)
    if (!await findBoard(db, owner, board)) throw new Problem('not-found')
    await endShare(db, owner, board)
    if (await findShare(db, owner, board)) throw new Problem('hidden')
    await removeAllShared(context.env.PICTURES, owner, board)
    return context.json({ isShared: false })
  })
}
