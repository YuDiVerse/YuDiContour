import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { unstable_readConfig as readConfig } from 'wrangler'
import { PAGES } from '../../scripts/hosting'
import { PLACES } from '../../scripts/places'
import { BACKUP_TIMES } from '../../worker/app'

/** What is easy to break in the configuration, and only shows after a deploy. */

const NAMES = ['production', 'preview'] as const
const app = (env: string) => readConfig({ config: 'wrangler.jsonc', env })
const sandbox = (env: string) => readConfig({ config: 'sandbox/wrangler.jsonc', env })

describe.each(NAMES)('the %s environment', name => {
  it('has the addresses that the build uses, and no other one', () => {
    for (const [config, address] of [[app(name), PLACES[name].app], [sandbox(name), PLACES[name].sandbox]] as const) {
      expect(config.routes).toEqual([{ pattern: new URL(address).hostname, zone_name: 'yudiverse.tech', custom_domain: true }])
      expect([config.workers_dev, config.preview_urls]).toEqual([false, false])
    }
  })

  it('names the account, so that another login cannot deploy', () => {
    expect(app(name).account_id).toMatch(/^[0-9a-f]{32}$/)
    expect(sandbox(name).account_id).toBe(app(name).account_id)
  })

  it('checks tokens, and starts the Worker for the API, the connected apps and the shared boards only', () => {
    const { main, assets } = app(name)
    expect(main?.replaceAll('\\', '/')).toMatch(/\/worker\/index\.ts$/)
    expect(assets).toMatchObject({ binding: 'ASSETS', run_worker_first: ['/api/*', '/s/*', '/embed/*', '/mcp', '/oauth/*', '/.well-known/*'], not_found_handling: '404-page' })
    expect(sandbox(name).main).toBeUndefined()
  })

  it('has every binding that the Worker uses', () => {
    const { d1_databases: databases, r2_buckets: buckets, kv_namespaces: stores, ratelimits, triggers, compatibility_flags: flags } = app(name)
    expect([...databases, ...buckets, ...stores, ...ratelimits].map(one => 'binding' in one ? one.binding : one.name)).toEqual(['DB', 'PICTURES', 'BACKUPS', 'OAUTH_KV', 'VISITOR_LIMIT', 'USER_LIMIT', 'VIEW_LIMIT', 'LIST_LIMIT', 'GALLERY_LIMIT', 'REPORT_LIMIT'])
    // Personal data stays in the EU. Without the trigger the trash would never get empty
    expect(buckets.map(({ jurisdiction }) => jurisdiction)).toEqual(['eu', 'eu'])
    expect(triggers.crons).toEqual([expect.any(String), BACKUP_TIMES])
    // Without it the library does not connect any app, and an address of a stranger could lead to our own servers
    expect(flags).toContain('global_fetch_strictly_public')
  })
})

it('keeps the two environments apart', () => {
  const [one, other] = NAMES.map(app)
  expect(one.name).not.toBe(other.name)
  // Deleting an account deletes the Firebase user, which must not break the account of the other place
  expect(PLACES.preview.firebase.project).not.toBe(PLACES.production.firebase.project)
  expect(one.d1_databases[0].database_name).not.toBe(other.d1_databases[0].database_name)
  const buckets = [one, other].flatMap(place => place.r2_buckets.map(bucket => bucket.bucket_name))
  expect(new Set(buckets).size).toBe(4)
  expect(one.kv_namespaces[0].id ?? 'one').not.toBe(other.kv_namespaces[0].id ?? 'other')
  expect(one.ratelimits.map(limit => limit.namespace_id)).not.toEqual(other.ratelimits.map(limit => limit.namespace_id))
})

it('has no code for tokens without a signature in the real Worker', () => {
  const seen = new Set<string>()
  const visit = (path: string) => {
    if (seen.has(path)) return
    seen.add(path)
    for (const [, next] of readFileSync(path, 'utf8').matchAll(/from '(\.[^']+)'/g)) visit(new URL(`${next}.ts`, new URL(path, 'file:///')).pathname.slice(1))
  }
  visit('worker/index.ts')
  expect([...seen]).toContain('worker/token.ts')
  expect([...seen]).not.toContain('worker/local.ts')
})

it('knows the address of every page', async () => {
  const source = readFileSync('src/store/route.ts', 'utf8')
  const first = [...source.matchAll(/first === '(\w+)'/g)].map(([, name]) => name)
  expect(first.length).toBeGreaterThan(5)
  for (const name of first) expect(PAGES.some(page => page === `/${name}` || page === `/${name}/*`), name).toBe(true)
})
