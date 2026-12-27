import { Hono, type Context } from 'hono'
import { viewerHeaders } from '../sandbox/headers'
import { CARD_SIZE, inHtml } from '../src/core/board/shareFile'
import type { Env } from './app'
import type { ProblemCode } from './errors'
import { openShare, type Shown } from './platform/shares'

/**
 * The pages of shared boards: `/s/` for people and `/embed/` for a frame in the page of somebody else. The Worker puts
 * the title and the picture of the board into `share.html`, so that messengers and search engines know them and the
 * picture is there before any script. All other pages of the app are files.
 */

const ABOUT = 'An interactive board for maths. Move it, turn it, and change its numbers.'

/** What the page of a board has in its head, and before its first script has run. */
function pageOf(template: string, { title, about, isInGallery }: Shown, link: string, origin: string): string {
  const [name, text] = [inHtml(title), inHtml(about || ABOUT)]
  const picture = `/api/public/boards/${link}`
  // The picture is the first thing to load, before the scripts take all connections
  const [light, dark] = ['(prefers-color-scheme: light)', 'not (prefers-color-scheme: light)']
  const head = [
    `<link rel="preload" as="image" fetchpriority="high" media="${light}" href="${picture}/light"><link rel="preload" as="image" fetchpriority="high" media="${dark}" href="${picture}/dark">`,
    `<link rel="preload" as="fetch" crossorigin href="${picture}">`,
    `<meta name="description" content="${text}">`,
    // WordPress and others ask there for the code that shows the board, see worker/public.ts
    `<link rel="alternate" type="application/json+oembed" title="${name}" href="${origin}/api/public/oembed?url=${encodeURIComponent(`${origin}/s/${link}`)}&amp;format=json">`,
    ...isInGallery ? [`<link rel="canonical" href="${origin}/s/${link}">`] : ['<meta name="robots" content="noindex">'],
    `<meta property="og:type" content="website"><meta property="og:site_name" content="Contour">`,
    `<meta property="og:title" content="${name}"><meta property="og:description" content="${text}"><meta property="og:url" content="${origin}/s/${link}">`,
    `<meta property="og:image" content="${origin}${picture}/card"><meta property="og:image:type" content="image/jpeg">`,
    `<meta property="og:image:width" content="${CARD_SIZE.width}"><meta property="og:image:height" content="${CARD_SIZE.height}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
  ].join('\n    ')
  const first = `<picture class="share-first"><source media="${light}" srcset="${picture}/light"><img alt="${name}" fetchpriority="high" src="${picture}/dark"></picture>`
  // Functions, because a text in place of them could have signs with a meaning, such as $&
  return template
    .replace(/<title>[^<]*<\/title>/, () => `<title>${name} · Contour</title>`)
    .replace('<!--share-head-->', () => head)
    .replace('<!--share-picture-->', () => first)
}

/** The same page for every link that shows nothing, whatever the reason is. */
const missingOf = (template: string) => template
  .replace(/<title>[^<]*<\/title>/, () => '<title>Nothing here · Contour</title>')
  .replace('<!--share-head-->', () => '<meta name="robots" content="noindex">')
  .replace('<!--share-picture-->', () => '')
  .replace('<div id="root">', () => '<div id="root" data-missing>')

async function show(context: Context<Env>, isEmbedded: boolean): Promise<Response> {
  const { origin, pathname } = new URL(context.req.url)
  // Another spelling such as /%65mbed/ leads here too, and the page itself would not know that it is the embedded one
  const link = pathname.startsWith(isEmbedded ? '/embed/' : '/s/') ? context.req.param('link') ?? '' : ''
  const shown = await openShare(context.env.DB, link)
  const file = await context.env.ASSETS.fetch(`${origin}/share`)
  if (!file.ok) throw new Error(`The page for shared boards is missing: ${file.status}`)
  const template = await file.text()
  return new Response(shown ? pageOf(template, shown, link, origin) : missingOf(template), {
    status: shown ? 200 : 404,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      ...viewerHeaders(context.env.SANDBOX, isEmbedded ? origin : null),
      ...!shown?.isInGallery && { 'X-Robots-Tag': 'noindex' },
    },
  })
}

const isPage = (path: string) => /^\/(s|embed)\//.test(path)

const TROUBLES: Partial<Record<ProblemCode, readonly [title: string, text: string]>> = {
  'too-many': ['Too many people at once', 'Many people open boards from your network at the moment. Wait a minute.'],
  resting: ['Enough for today', 'So many people were here today that the server has reached its limit. Shared boards open again after midnight UTC.'],
}

/** People see this one, so an error is a page too. Null for the addresses of the API. */
export function troublePage(address: string, code: ProblemCode, status: number, sandbox: string): Response | null {
  const { pathname, origin } = new URL(address)
  if (!isPage(pathname)) return null
  const [title, text] = TROUBLES[code] ?? ['This did not work', 'Something went wrong on our side. Try it again in a minute.']
  return new Response(`<!doctype html>
<html lang="en">
  <head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="dark light"><meta name="robots" content="noindex"><title>${title} · Contour</title></head>
  <body style="max-width: 30rem; margin: 20vh auto; padding: 0 1.5rem; font: 1rem/1.5 system-ui, sans-serif"><h1>${title}</h1><p>${text}</p><p><a href="">Try again</a></p></body>
</html>
`, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Retry-After': '60', ...viewerHeaders(sandbox, pathname.startsWith('/embed/') ? origin : null) } })
}

export function pageRoutes() {
  const app = new Hono<Env>()
  app.get('/s/:link{.*}', context => show(context, false))
  app.get('/embed/:link{.*}', context => show(context, true))
  return app
}
