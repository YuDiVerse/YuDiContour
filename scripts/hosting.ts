// Adds the files with which Cloudflare serves the two builds: headers, addresses and the page for a wrong address.
import { copyFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { appHeaders, EMBED_PAGE, FOR_ALL, sandboxHeaders } from '../sandbox/headers.ts'
import { PYODIDE_VERSION } from './python-files.ts'

type Rules = Record<string, Record<string, string>>

/**
 * For files with a hash in their name. Not `immutable`: while a new version spreads, a file can be missing
 * for a moment, and the browser would keep that answer. So it uses its copy at once and asks behind it.
 */
const HASHED = 'public, max-age=600, stale-while-revalidate=2592000'
const FOR_EVER = 'public, max-age=31536000, immutable'
/** Only for the real addresses. It says nothing about other names of the domain. */
const HTTPS = { 'Strict-Transport-Security': 'max-age=31536000' }

/**
 * The addresses of the app that are no files. Every other one gets the same page with the status 404.
 * An address in `src/store/route.ts` that is missing here still works, but search engines skip it.
 */
export const PAGES = ['/account', '/admin', '/authorize', '/boards', '/connect', '/docs', '/examples', '/gallery', '/help', '/lessons', '/privacy', '/terms', '/board/*', '/examples/*', '/lessons/*']

const POLICY = 'Content-Security-Policy'

const textOf = (rules: Rules) => Object.entries(rules)
  .map(([path, headers]) => [path, ...Object.entries(headers).map(([name, value]) => (name.startsWith('!') ? `  ${name}` : `  ${name}: ${value}`))].join('\n')).join('\n\n') + '\n'

export interface Origins { app: string; sandbox: string; signInPage: string; /** Search engines leave it out. */ isHidden?: boolean }

export function addHosting(root: string, { app, sandbox, signInPage, isHidden }: Origins): void {
  const https = { ...app.startsWith('https:') && HTTPS, ...isHidden && { 'X-Robots-Tag': 'noindex' } }
  const dist = join(root, 'dist')
  const appRules = { '/*': { ...appHeaders(sandbox, signInPage), ...https }, '/assets/*': { 'Cache-Control': HASHED, ...FOR_ALL }, '/pictures/*': { 'Cache-Control': HASHED } }
  writeFileSync(join(dist, '_headers'), textOf(appRules))
  writeFileSync(join(dist, '_redirects'), PAGES.map(path => `${path} / 200\n`).join(''))
  copyFileSync(join(dist, 'index.html'), join(dist, '404.html'))
  const sandboxRules: Rules = {
    '/*': { ...sandboxHeaders({ app }), ...https },
    // Cloudflare joins the rules of an address, and a browser follows both policies then. The sign takes the first one away
    [EMBED_PAGE]: { [`! ${POLICY}`]: '', [POLICY]: sandboxHeaders({ embeddedAt: sandbox })[POLICY] },
    '/assets/*': { 'Cache-Control': HASHED, ...FOR_ALL },
    // The version is in the path, so these never change
    [`/python/${PYODIDE_VERSION}/*`]: { 'Cache-Control': FOR_EVER, ...FOR_ALL },
  }
  writeFileSync(join(root, 'dist-sandbox', '_headers'), textOf(sandboxRules))
}
