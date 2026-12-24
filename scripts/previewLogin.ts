// The preview is behind a login of Cloudflare Access. The checks pass it with a service token, see docs/accounts.md.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { BrowserContext } from '@playwright/test'

export interface ServiceToken { id: string; secret: string }

/** Git ignores it. */
export const TOKEN_FILE = '.access.json'

/** Null when there is no file. A wrong file is an error, because the checks would then blame something else. */
export function readToken(root: string): ServiceToken | null {
  const path = join(root, TOKEN_FILE)
  if (!existsSync(path)) return null
  let found: Partial<ServiceToken> | null = null
  try {
    found = JSON.parse(readFileSync(path, 'utf8')) as Partial<ServiceToken> | null
  } catch { /* Said below */ }
  const { id, secret } = found ?? {}
  // Never with the content, because it is a secret
  if (typeof id !== 'string' || typeof secret !== 'string' || !/^[\w.-]+$/.test(id) || !/^\w+$/.test(secret)) {
    throw new Error(`${TOKEN_FILE} must look like {"id": "….access", "secret": "…"}`)
  }
  return { id, secret }
}

/** The token for exactly one origin. Everybody else gets nothing. */
export const loginHeaders = (url: string, app: string, token: ServiceToken | null): Record<string, string> =>
  token !== null && new URL(url).origin === new URL(app).origin ? { 'CF-Access-Client-Id': token.id, 'CF-Access-Client-Secret': token.secret } : {}

/** Access leads to its own login, or refuses at once. */
export const isLogin = (status: number, location: string | null) =>
  status === 403 || (status >= 300 && status < 400 && location !== null && new URL(location, 'https://relative.invalid').hostname.endsWith('.cloudflareaccess.com'))

/**
 * Lets the pages of this browser pass the login. The token goes to the app only, also when the app leads
 * somewhere else: the browser follows that without it.
 */
export async function passLogin(context: BrowserContext, app: string, token: ServiceToken): Promise<void> {
  await context.route(url => url.origin === new URL(app).origin, async route => {
    const request = route.request()
    try {
      const response = await route.fetch({ headers: { ...await request.allHeaders(), ...loginHeaders(request.url(), app, token) }, maxRedirects: 0 })
      await route.fulfill({ response })
    } catch {
      // The page was closed, or there is no connection
      await route.abort().catch(() => {})
    }
  })
}
