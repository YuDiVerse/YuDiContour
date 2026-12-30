import { Hono, type Context } from 'hono'
import { sizeOf } from '../src/core/board/pictureFile'
import { CARD_SIZE, EMBED_SIZE, embedCode, LONGEST_REPORT, REASONS, SUBJECTS } from '../src/core/board/shareFile'
import type { Env } from './app'
import { Problem } from './errors'
import { openShared, type Part } from './platform/sharedFiles'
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

async function shareOf(context: Context<Env>, link = context.req.param('link') ?? ''): Promise<Shown> {
  const found = await openShare(context.env.DB, link)
  if (!found) throw new Problem('not-found')
  return found
}

async function partOf(context: Context<Env>, part: Part): Promise<Response> {
  const found = await openShared(context.env.PICTURES, await shareOf(context), part, work => later(context, work))
  if (!found) throw new Problem('not-found')
  return found
}

/** The link of a board in the address that somebody pasted, or a text that is none. */
function linkIn(address: string, host: string): string {
  const url = URL.canParse(address) ? new URL(address) : null
  return (url?.host === host && /^\/(?:s|embed)\/([^/]+)\/?$/.exec(url.pathname)?.[1]) || ''
}

/** The smaller one of what we would like and what the other page has room for. */
const within = (wanted: number, most: string | undefined) => (most !== undefined && /^[1-9]\d{0,5}$/.test(most) ? Math.min(wanted, Number(most)) : wanted)

/** `<time>.<link>` of the last board that the visitor has. */
function afterOf(text: string | undefined): { at: number; link: string } | null {
  if (text === undefined) return null
  const [, at, link] = /^(\d{1,15})\.([A-Za-z0-9_-]{24})$/.exec(text) ?? []
  if (!at || !link) throw new Problem('bad-request')
  return { at: Number(at), link }
}

export function publicRoutes() {
  const app = new Hono<Env>()

  // Whoever has a link can get these anyway. The page of a board in a frame without an origin is a stranger here, see `FOR_ALL`.
  // Before the work, so that an answer that says no has them too
  app.on('GET', ['/boards/:link', '/boards/:link/*', '/oembed'], async (context, next) => {
    context.header('Access-Control-Allow-Origin', '*')
    context.header('Cross-Origin-Resource-Policy', 'cross-origin')
    await next()
  })

  /** WordPress and others ask here how to show a link that somebody pasted, see https://oembed.com. The page of the board has the address. */
  app.get('/oembed', async context => {
    const { url = '', format = 'json', maxwidth, maxheight } = context.req.query()
    if (format !== 'json') throw new Problem('only-json')
    const { origin, host } = new URL(context.req.url)
    const link = linkIn(url, host)
    const { title } = await shareOf(context, link)
    const size = { width: within(EMBED_SIZE.width, maxwidth), height: within(EMBED_SIZE.height, maxheight) }
    // A picture may not be larger than the room either, and there is only one that everybody can show
    const hasRoom = within(CARD_SIZE.width, maxwidth) === CARD_SIZE.width && within(CARD_SIZE.height, maxheight) === CARD_SIZE.height
    return context.json({
      version: '1.0', type: 'rich', provider_name: 'Contour', provider_url: origin, title, html: embedCode(origin, link, title, size), ...size,
      ...hasRoom && { thumbnail_url: `${origin}/api/public/boards/${link}/card`, thumbnail_width: CARD_SIZE.width, thumbnail_height: CARD_SIZE.height },
    })
  })

  app.get('/boards', async context => {
    const { subject = null, q = '', after } = context.req.query()
    if ((subject !== null && !(SUBJECTS as readonly string[]).includes(subject)) || q.length > 100) throw new Problem('bad-request')
    // Everybody can ask, and a search reads every board that is there
    if (!(await context.env.GALLERY_LIMIT.limit({ key: context.get('visitor') })).success) throw new Problem('too-many')
    const { boards, hasMore } = await listGallery(context.env.DB, { subject, words: q, after: afterOf(after) })
    const last = boards.at(-1)
    return context.json({ boards, next: hasMore && last ? `${last.sharedAt}.${last.link}` : null })
  })

  app.get('/boards/:link', async context => context.body((await partOf(context, 'board')).body!, 200, { 'Content-Type': 'application/octet-stream' }))

  // Only when a visitor runs code that uses it
  app.get('/boards/:link/data', async context => context.body((await partOf(context, 'data')).body!, 200, { 'Content-Type': 'application/octet-stream' }))

  app.get('/boards/:link/:picture{light|dark|card}', async context => {
    const part = context.req.param('picture') as Part
    const bytes = await (await partOf(context, part)).arrayBuffer()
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
