import { createHash, randomBytes } from 'node:crypto'
import { test, expect, type Page } from '@playwright/test'
import { expectNoProblems } from './access'
import { button, newUser, title } from './account'
import { signInAs, stayHere } from './googleScript'

/** An app that connects to the MCP server, as far as the user sees it. The app is the one in scripts/cloud.ts. */

const APP = 'local-test'
const BACK = 'http://127.0.0.1:6276/oauth/callback'
const verifier = randomBytes(32).toString('base64url')

const question = (change: Record<string, string> = {}) => `/authorize?${new URLSearchParams({
  response_type: 'code', client_id: APP, redirect_uri: BACK, scope: 'boards:read boards:write', state: 'st&te',
  resource: `${test.info().project.use.baseURL}/mcp`, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', ...change,
})}`

/** What the browser brings to the app. */
async function answerOf(page: Page, press: () => Promise<void>) {
  await page.route(`${BACK}**`, route => route.fulfill({ contentType: 'text/html', body: '<title>The app</title>' }))
  await press()
  await page.waitForURL(`${BACK}**`)
  return new URL(page.url()).searchParams
}

async function tokensFor(page: Page, code: string) {
  const answer = await page.request.post(`${test.info().project.use.baseURL}/oauth/token`, { form: { grant_type: 'authorization_code', client_id: APP, code, code_verifier: verifier, redirect_uri: BACK } })
  return await answer.json() as { access_token: string; scope: string }
}

async function tool(page: Page, token: string, name: string, input: object = {}) {
  const answer = await page.request.post(`${test.info().project.use.baseURL}/mcp`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json, text/event-stream' },
    data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: input } },
  })
  const text = await answer.text()
  // A refusal has no text
  const json = /^data: (.+)$/m.exec(text)?.[1] ?? (text || '{}')
  return { status: answer.status(), result: (JSON.parse(json) as { result?: { isError?: boolean; content: { text: string }[]; structuredContent: Record<string, string> } }).result }
}

test('connects an app, which makes a board, and disconnects it', async ({ page }) => {
  await stayHere(page.context())
  // The app sends somebody who is not signed in, and has no account
  await page.goto(question())
  await title(page, 'Sign in to connect an app')
  await signInAs(page, () => button(page, 'Continue with Google').click(), 'connects@example.com')
  await page.getByLabel('I am 18 or older').check()
  await button(page, 'Create account').click()

  await title(page, 'Connect Test app?')
  await expect(page.getByText('connects@example.com')).toBeVisible()
  await expect(page.getByText('an address that we do not know')).toBeVisible()
  await expect(page.getByText('127.0.0.1, which is this computer')).toBeVisible()
  await expectNoProblems(page, 'the question')

  const answer = await answerOf(page, () => button(page, 'Connect').click())
  expect(answer.get('state')).toBe('st&te')
  const { access_token: token, scope } = await tokensFor(page, answer.get('code')!)
  expect(scope).toBe('boards:read boards:write')

  // The board opens from the link, and its code waits
  const { result } = await tool(page, token, 'create_board', { name: 'From the app', frames: [{ name: 'Waves', mode: '2d', code: "plot(lambda x: sin(x))\nprint('it ran')" }] })
  expect(result?.isError ?? false, result?.content[0].text).toBe(false)
  await page.goto(result!.structuredContent.link)
  await expect(page.getByText('does not run by itself')).toBeVisible()
  await expect(page.getByText('it ran')).toHaveCount(0)

  await page.goto('/account')
  const app = page.getByRole('listitem').filter({ hasText: 'Test app' })
  await expect(app).toContainText('Reads, makes and changes boards · last used within the last hour')
  await expectNoProblems(page, 'the account')
  await button(page, 'Disconnect Test app').click()
  await expect(page.getByText('No app is connected.')).toBeVisible()
  expect((await tool(page, token, 'list_boards')).status).toBe(401)
})

test('lets the user say no, or only allow reading', async ({ page }) => {
  await newUser(page, 'careful@example.com')
  await page.goto(question())
  await title(page, 'Connect Test app?')
  const no = await answerOf(page, () => button(page, 'Do not connect').click())
  expect([no.get('error'), no.get('state'), no.get('code')]).toEqual(['access_denied', 'st&te', null])

  await page.goto(question())
  await page.getByLabel('It can also make and change boards').uncheck()
  const yes = await answerOf(page, () => button(page, 'Connect').click())
  const { access_token: token, scope } = await tokensFor(page, yes.get('code')!)
  expect(scope).toBe('boards:read')
  expect((await tool(page, token, 'list_boards')).status).toBe(200)
  expect((await tool(page, token, 'create_board', { name: 'No', frames: [] })).status).toBe(403)

  // An app that only wants to read cannot get more
  await page.goto(question({ scope: 'boards:read' }))
  await title(page, 'Connect Test app?')
  await expect(page.getByLabel('It can also make and change boards')).toHaveCount(0)
})

test('does not send anybody to an address that the app does not have', async ({ page }) => {
  await newUser(page, 'wary@example.com')
  await page.goto(question({ redirect_uri: 'https://evil.example/callback' }))
  await title(page, 'This did not work')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByRole('link', { name: /Go back to/ })).toHaveCount(0)
  await expectNoProblems(page, 'the refusal')

  // The address is right, and something else is wrong
  await page.goto(question({ code_challenge_method: 'plain' }))
  await title(page, 'This did not work')
  await expect(page.getByRole('link', { name: 'Go back to 127.0.0.1' })).toHaveAttribute('href', /^http:\/\/127\.0\.0\.1:6276\/oauth\/callback\?error=/)
})

test('says how to connect an app, also on a phone', async ({ page }) => {
  await stayHere(page.context())
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/connect')
    await title(page, 'Contour in Claude and other apps')
    await expect(page.getByRole('textbox', { name: 'The address of Contour for apps' })).toHaveValue(`${test.info().project.use.baseURL}/mcp`)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await expectNoProblems(page, `the steps at ${width}`)
  }
})
