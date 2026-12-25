import { Hono, type Context } from 'hono'
import { sizeOf } from '../src/core/board/pictureFile'
import { LONGEST_REPORT, REASONS, SUBJECTS } from '../src/core/board/shareFile'
import type { Env } from './app'
import { Problem } from './errors'
import { readShared, type Part } from './platform/sharedFiles'
import { listGallery, openShare, report, type Shown } from './platform/shares'
import { bodyOf, textOf } from './request'

/**
 * What everybody can ask, below `/api/public`. A link that never was, one that is off, a hidden board, one in the
 * trash and one of a blocked account all give the same answer.
 */

/** Does it after the answer, where that is possible. */
function later(context: Context<Env>, work: Promise<unknown>): void {
  try {
    context.executionCtx.waitUntil(work)
  } catch {
    // Not on Cloudflare. It goes on by itself
  }
}

async function shareOf(context: Context<Env>): Promise<Shown> {
  const found = await openShare(context.env.DB, context.req.param('link') ?? '')
  if (!found) throw new Problem('not-found')
  return found
}

async function partOf(context: Context<Env>, part: Part): Promise<ArrayBuffer> {
  const bytes = await readShared(context.env.PICTURES, await shareOf(context), part, work => later(context, work))
  if (!bytes) throw new Problem('not-found')
  return bytes
}

/** `<time>.<link>` of the last board that the visitor has. */
function afterOf(text: string | undefined): { at: number; link: string } | null {
  if (text === undefined) return null
  const [, at, link] = /^(\d{1,15})\.([A-Za-z0-9_-]{24})$/.exec(text) ?? []
  if (!at || !link) throw new Problem('bad-request')
  return { at: Number(at), link }
}

export function publicRoutes() {
  const app = new Hono<Env>()

  app.get('/boards', async context => {
    const { subject = null, q = '', after } = context.req.query()
    if ((subject !== null && !(SUBJECTS as readonly string[]).includes(subject)) || q.length > 100) throw new Problem('bad-request')
    // Everybody can ask, and a search reads every board that is there
    if (!(await context.env.GALLERY_LIMIT.limit({ key: context.get('visitor') })).success) throw new Problem('too-many')
    const { boards, hasMore } = await listGallery(context.env.DB, { subject, words: q, after: afterOf(after) })
    const last = boards.at(-1)
    return context.json({ boards, next: hasMore && last ? `${last.sharedAt}.${last.link}` : null })
  })

  app.get('/boards/:link', async context => context.body(await partOf(context, 'board'), 200, { 'Content-Type': 'application/octet-stream' }))

  // Only when a visitor runs code that uses it
  app.get('/boards/:link/data', async context => context.body(await partOf(context, 'data'), 200, { 'Content-Type': 'application/octet-stream' }))

  app.get('/boards/:link/:picture{light|dark|card}', async context => {
    const part = context.req.param('picture') as Part
    const bytes = await partOf(context, part)
    // All three were checked when the board was shared, and the first bytes say it again. So it never is a page
    return context.body(bytes, 200, { 'Content-Type': sizeOf(new Uint8Array(bytes))?.type ?? 'application/octet-stream' })
  })

  app.post('/boards/:link/report', async context => {
    // Another page could send reports from the browsers of its visitors
    const site = context.req.header('Sec-Fetch-Site')
    if (site !== undefined && site !== 'same-origin') throw new Problem('bad-request')
    if (!(await context.env.REPORT_LIMIT.limit({ key: context.get('visitor') })).success) throw new Problem('too-many')
    const { reason, text } = await bodyOf(context)
    if (typeof reason !== 'string' || !Object.hasOwn(REASONS, reason)) throw new Problem('bad-request')
    await report(context.env.DB, await shareOf(context), reason, textOf(text ?? '', LONGEST_REPORT, true), Date.now())
    return context.json({ isReported: true })
  })

  return app
}
