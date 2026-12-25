import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { D1Database, D1PreparedStatement, D1Result, Fetcher, KVNamespace, R2Bucket } from '@cloudflare/workers-types'
import { getPlatformProxy } from 'wrangler'
import { createApp } from '../../worker/app'
import type { Bindings } from '../../worker/platform/bindings'
import { checkToken } from '../../worker/token'
import { goodClaims, newKeys, only, PROJECT, sign } from './tokens'

/** The API with the real database and file storage of Cloudflare on this computer, and with tokens that are really signed. */

interface Written { rowsRead: number; rowsWritten: number }

/** The same database, which also remembers every question and counts the rows as the bill does. */
function watched(db: D1Database, seen: Set<string>, count: Written): D1Database {
  const add = <T extends D1Result | undefined>(result: T): T => {
    count.rowsRead += result?.meta?.rows_read ?? 0
    count.rowsWritten += result?.meta?.rows_written ?? 0
    return result
  }
  const real = new WeakMap<object, D1PreparedStatement>()
  const wrap = (statement: D1PreparedStatement): D1PreparedStatement => {
    const wrapped = {
      bind: (...values: unknown[]) => wrap(statement.bind(...values)),
      all: async () => add(await statement.all()),
      run: async () => add(await statement.run()),
      first: async (column?: string) => {
        const row = add(await statement.all<Record<string, unknown>>()).results[0]
        return row === undefined ? null : column === undefined ? row : row[column]
      },
    } as unknown as D1PreparedStatement
    real.set(wrapped, statement)
    return wrapped
  }
  return {
    prepare: (sql: string) => { seen.add(sql); return wrap(db.prepare(sql)) },
    batch: async (list: D1PreparedStatement[]) => (await db.batch(list.map(one => real.get(one)!))).map(add),
  } as unknown as D1Database
}

type InTokens = Record<'reads' | 'writes' | 'deletes' | 'lists', number>

/** The same storage of tokens, which counts what the bill counts. */
function counted(kv: KVNamespace, count: InTokens): KVNamespace {
  const names: Record<string, keyof InTokens> = { get: 'reads', getWithMetadata: 'reads', put: 'writes', delete: 'deletes', list: 'lists' }
  return Object.fromEntries(Object.entries(names).map(([name, kind]) => [name, (...values: unknown[]) => {
    count[kind]++
    return (kv as unknown as Record<string, (...all: unknown[]) => unknown>)[name](...values)
  }])) as unknown as KVNamespace
}

export async function startServer() {
  // Otherwise all test files write to one file in the home of the user, and on Windows two of them at once are an error
  const registry = mkdtempSync(join(tmpdir(), 'contour-registry-'))
  process.env.WRANGLER_REGISTRY_PATH = registry
  const platform = await getPlatformProxy<{ DB: D1Database; PICTURES: R2Bucket; BACKUPS: R2Bucket; OAUTH_KV: KVNamespace }>({ configPath: 'worker/wrangler.local.jsonc', persist: false })
  const { DB: db, PICTURES: pictures, BACKUPS: backups, OAUTH_KV: tokens } = platform.env
  for (const file of readdirSync('worker/migrations').sort()) {
    const sql = readFileSync(`worker/migrations/${file}`, 'utf8').replace(/--.*$/gm, '')
    // A trigger has a semicolon inside
    for (const statement of sql.split(/;\s*(?:\n|$)/).map(one => one.replace(/\s+/g, ' ').trim()).filter(Boolean)) await db.prepare(statement).run()
  }
  const keys = await newKeys()
  const app = createApp({ firebase: 'https://firebase.test', readToken: (token, project) => checkToken(token, project, only(keys)) })
  const limits = { visitor: true, user: true, view: true, list: true, gallery: true, report: true }
  const statements = new Set<string>()
  const count: Written = { rowsRead: 0, rowsWritten: 0 }
  const inTokens = { reads: 0, writes: 0, deletes: 0, lists: 0 }
  const env: Bindings = {
    DB: watched(db, statements, count), PICTURES: pictures, BACKUPS: backups, OAUTH_KV: counted(tokens, inTokens), APP: 'https://contour.test', ACCOUNT: 'our-account', FIREBASE_PROJECT: PROJECT, FIREBASE_KEY: 'public',
    VISITOR_LIMIT: { limit: async () => ({ success: limits.visitor }) }, USER_LIMIT: { limit: async () => ({ success: limits.user }) },
    VIEW_LIMIT: { limit: async () => ({ success: limits.view }) }, LIST_LIMIT: { limit: async () => ({ success: limits.list }) }, GALLERY_LIMIT: { limit: async () => ({ success: limits.gallery }) }, REPORT_LIMIT: { limit: async () => ({ success: limits.report }) }, SANDBOX: 'https://sandbox.test', ADMINS: 'root, somebody-else',
    // The build is not there, so this is the page as it is in the source
    ASSETS: { fetch: async (address: string) => new Response(address === 'https://contour.test/share' ? readFileSync('share.html') : null, { status: address === 'https://contour.test/share' ? 200 : 404 }) } as unknown as Fetcher,
  }
  const seconds = () => Math.floor(Date.now() / 1000)
  const tokenOf = (sub: string, change: object = {}) =>
    sign(keys, { ...goodClaims(seconds()), sub, email: `${sub}@example.com`, picture: `https://example.com/${sub}.png`, ...change })
  return {
    db, pictures, backups, tokens, inTokens, app, env, limits, statements, tokenOf, seconds,
    fetch: (request: Request) => app.fetch(request, env),
    /** What an action costs. */
    async costOf(action: () => Promise<unknown>): Promise<Written> {
      const before = { ...count }
      await action()
      return { rowsRead: count.rowsRead - before.rowsRead, rowsWritten: count.rowsWritten - before.rowsWritten }
    },
    async stop() {
      await platform.dispose()
      rmSync(registry, { recursive: true, force: true, maxRetries: 5 })
    },
  }
}
export type Server = Awaited<ReturnType<typeof startServer>>
