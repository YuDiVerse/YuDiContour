import { createServer, type IncomingHttpHeaders, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { test, expect } from '@playwright/test'
import { isLogin, loginHeaders, passLogin } from '../scripts/previewLogin'

/** The checks of the preview have a token that opens it. Here two small servers stand in for the preview and for everybody else. */

interface Answer { status: number; headers?: Record<string, string>; body?: string }

const token = { id: 'checks.access', secret: 'abc123' }
const seen: { who: string; path: string; headers: IncomingHttpHeaders }[] = []
const servers: Server[] = []

async function serve(who: string, answer: (path: string, headers: IncomingHttpHeaders) => Answer) {
  const server = createServer((request, response) => {
    seen.push({ who, path: request.url!, headers: request.headers })
    const { status, headers, body } = answer(request.url!, request.headers)
    response.writeHead(status, headers).end(body)
  })
  servers.push(server)
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

test.afterAll(() => servers.forEach(server => server.close()))

test('gives the token of the checks to the preview and to nobody else', async ({ browser }) => {
  const other = await serve('other', () => ({ status: 200, headers: { 'Content-Type': 'text/html', 'Access-Control-Allow-Origin': '*' }, body: 'other' }))
  const app = await serve('app', (path, headers): Answer => {
    if (headers['cf-access-client-secret'] !== token.secret) return { status: 302, headers: { Location: `${other}/login` } }
    if (path === '/leads-away') return { status: 302, headers: { Location: `${other}/away` } }
    return { status: 200, headers: { 'Content-Type': 'text/html' }, body: `<p>the app</p><img src="${other}/picture"><iframe src="${other}/sandbox"></iframe><script>fetch('${other}/api')</script>` }
  })
  // The browser takes answers of `passLogin` for public ones, which may not reach this computer
  const context = await browser.newContext({ permissions: ['local-network-access'] })
  await passLogin(context, app, token)
  const page = await context.newPage()
  await page.goto(app)
  await expect(page.getByText('the app')).toBeVisible()
  await expect.poll(() => seen.filter(({ who }) => who === 'other').map(({ path }) => path).sort()).toEqual(['/api', '/picture', '/sandbox'])
  await page.goto(`${app}/leads-away`).catch(() => {})
  const popup = page.waitForEvent('popup')
  await page.evaluate(url => { window.open(url) }, `${other}/popup`)
  await (await popup).waitForLoadState()

  expect(seen.some(({ who }) => who === 'app')).toBe(true)
  for (const { path, headers } of seen.filter(({ who }) => who === 'other')) {
    expect([path, Object.keys(headers).filter(name => name.startsWith('cf-access'))]).toEqual([path, []])
  }
  await context.close()
})

test('knows the login of Access, and an address that only looks like the preview', () => {
  expect(isLogin(302, 'https://yudiverse.cloudflareaccess.com/cdn-cgi/access/login/contour-preview?kid=1')).toBe(true)
  expect([isLogin(403, null), isLogin(200, null), isLogin(301, '/boards'), isLogin(302, 'https://cloudflareaccess.com.example.com/')]).toEqual([true, false, false, false])
  const app = 'https://contour-preview.yudiverse.tech'
  expect(Object.keys(loginHeaders(`${app}/api/health`, app, token))).toHaveLength(2)
  for (const url of ['https://contour-preview-sandbox.yudiverse.tech/', 'http://contour-preview.yudiverse.tech/', 'https://contour-preview.yudiverse.tech.example.com/', 'https://contour.yudiverse.tech/']) {
    expect([url, loginHeaders(url, app, token)]).toEqual([url, {}])
  }
  expect(loginHeaders(app, app, null)).toEqual({})
})
