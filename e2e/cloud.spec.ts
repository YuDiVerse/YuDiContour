import { readFile } from 'node:fs/promises'
import { test, expect, type Browser, type Page } from '@playwright/test'
import { emulatorOf } from '../sandbox/headers'
import { expectNoProblems } from './access'
import { signInAs, stayHere } from './googleScript'

/**
 * The app as Cloudflare serves it: with the Worker, its database, the headers of both origins and the
 * emulator of the sign-in, see scripts/cloud.ts. Each test has its own user, because they run at once.
 */

const emulatorAt = (page: Page) => emulatorOf(Number(new URL(page.url()).port))
const admin = { Authorization: 'Bearer owner' }

/** Everybody that Firebase knows with this address. */
async function atFirebase(page: Page, email: string) {
  const answer = await page.request.post(`${emulatorAt(page)}/identitytoolkit.googleapis.com/v1/projects/demo-contour/accounts:query`, { headers: admin, data: {} })
  const { userInfo = [] } = await answer.json() as { userInfo?: { email?: string }[] }
  return userInfo.filter(user => user.email === email).length
}

/** The newest link that was sent to this address. */
async function linkFor(page: Page, email: string) {
  const { oobCodes } = await (await page.request.get(`${emulatorAt(page)}/emulator/v1/projects/demo-contour/oobCodes`)).json() as { oobCodes: { email: string; oobLink: string }[] }
  return oobCodes.filter(code => code.email === email).at(-1)!.oobLink
}

const title = (page: Page, name: string) => expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function open(page: Page) {
  const others = await stayHere(page.context())
  await page.goto('/account')
  await title(page, 'Sign in')
  return others
}

async function makeAccount(page: Page, name: string) {
  await title(page, 'Create your account')
  await page.getByLabel('Your name').fill(name)
  await page.getByLabel('I am 18 or older').check()
  await button(page, 'Create account').click()
  await expect(page.getByRole('heading', { name: 'Ways to sign in' })).toBeVisible()
}

for (const [way, slug] of [['Google', 'google'], ['GitHub', 'github']] as const) {
  test(`signs in with ${way}, and asks for the age once`, async ({ page }) => {
    const email = `${slug}@example.com`
    const others = await open(page)
    await signInAs(page, () => button(page, `Continue with ${way}`).click(), email, 'Ada L')
    await title(page, 'Create your account')
    await expect(page.getByLabel('Your name')).toHaveValue('Ada L')
    await expect(button(page, 'Create account')).toBeDisabled()
    await makeAccount(page, 'Ada')
    await expect(page.getByRole('listitem').filter({ hasText: way })).toContainText(`${way} connected`)

    // Still there after a reload, and the other pages know it
    await page.reload()
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Ada')
    await expect(page.getByRole('link', { name: 'Account', exact: true })).toBeVisible()
    await button(page, 'Sign out').click()
    await title(page, 'Sign in')
    await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible()

    await signInAs(page, () => button(page, `Continue with ${way}`).click(), email)
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Ada')
    // Only the emulator's own page asked for its fonts
    expect(others.filter(url => !/unpkg\.com|fonts\.googleapis\.com/.test(url))).toEqual([])
  })
}

test('signs in with a link in an email, in this browser and in another one', async ({ page, browser }) => {
  const email = 'link@example.com'
  await open(page)
  await page.getByLabel('Email address').fill(email)
  await button(page, 'Send me a link').click()
  await title(page, 'Look into your mail')
  const link = await linkFor(page, email)
  await page.goto(link)
  await title(page, 'Create your account')
  // The code of the link is not left in the address
  await expect(page).toHaveURL(/\/account$/)
  await makeAccount(page, 'Link')
  await expect(page.getByText(`A link to ${email} always works too.`)).toBeVisible()

  // The same link does not work twice, and somebody else would have to know the address
  const other = await newVisitor(browser, page)
  await other.goto(link)
  await title(other, 'Is this link yours?')
  await other.getByLabel('Email address').fill(email)
  await button(other, 'Sign in').click()
  await expect(other.getByRole('alert')).toContainText('used already')

  await other.goto('/account')
  await other.getByLabel('Email address').fill(email)
  await button(other, 'Send me a link').click()
  await title(other, 'Look into your mail')
  const third = await newVisitor(browser, page)
  await third.goto(await linkFor(page, email))
  await third.getByLabel('Email address').fill('eve@example.com')
  await button(third, 'Sign in').click()
  await expect(third.getByRole('alert')).toContainText('not the email address')
  await third.getByLabel('Email address').fill(email)
  await button(third, 'Sign in').click()
  await expect(third.getByLabel('Name', { exact: true })).toHaveValue('Link')
  await other.context().close()
  await third.context().close()
})

async function newVisitor(browser: Browser, page: Page) {
  const context = await browser.newContext({ baseURL: new URL(page.url()).origin })
  await stayHere(context)
  return context.newPage()
}

test('changes the name, connects another way, and gives the data', async ({ page }) => {
  await open(page)
  await signInAs(page, () => button(page, 'Continue with GitHub').click(), 'details@example.com')
  await makeAccount(page, 'First')
  await page.getByLabel('Name', { exact: true }).fill('Second')
  await button(page, 'Save').click()
  await expect(page.getByRole('status')).toContainText('The name is saved')

  await signInAs(page, () => button(page, 'Connect Google').click(), 'details@example.com')
  await expect(page.getByRole('status')).toContainText('You can sign in with Google now')
  await button(page, 'Disconnect GitHub').click()
  await expect(button(page, 'Connect GitHub')).toBeVisible()

  const downloading = page.waitForEvent('download')
  await button(page, 'Download my data').click()
  const { account } = JSON.parse(await readFile(await (await downloading).path(), 'utf8'))
  expect(account).toMatchObject({ name: 'Second', email: 'details@example.com', blockedAt: null })
  expect(Date.now() - account.adultConfirmedAt).toBeLessThan(120_000)
})

test('deletes the account and the Firebase user', async ({ page }) => {
  const email = 'gone@example.com'
  await open(page)
  await signInAs(page, () => button(page, 'Continue with Google').click(), email)
  const asking = page.waitForRequest(request => request.url().endsWith('/api/account') && request.method() === 'POST')
  await makeAccount(page, 'Gone')
  const { authorization } = (await asking).headers()
  expect(await atFirebase(page, email)).toBe(1)

  await button(page, 'Delete my account').click()
  await button(page, 'Keep it').click()
  await button(page, 'Delete my account').click()
  await button(page, 'Delete for ever').click()
  await expect(page.getByRole('status')).toContainText('Your account is deleted')
  await title(page, 'Sign in')
  expect(await atFirebase(page, email)).toBe(0)
  // The token of before is valid for an hour, and brings nothing back
  expect(await (await page.request.get('/api/account', { headers: { authorization } })).json()).toMatchObject({ error: { code: 'no-account' } })
  expect((await page.request.post('/api/account', { headers: { authorization }, data: { isAdult: true, name: 'Back' } })).status()).toBe(401)
})

test('asks for a new sign-in before it deletes, when the last one is long ago', async ({ page }) => {
  await open(page)
  await signInAs(page, () => button(page, 'Continue with Google').click(), 'late@example.com')
  await makeAccount(page, 'Late')
  await page.route('**/api/account', route => route.request().method() === 'DELETE' ? route.fulfill({ status: 403, json: { error: { code: 'sign-in-again', message: '' } } }) : route.fallback())
  await button(page, 'Delete my account').click()
  await button(page, 'Delete for ever').click()
  await expect(page.getByRole('alert')).toContainText('sign in once more')
  await title(page, 'Sign in')
})

test('follows another tab that signs out and signs in somebody else', async ({ page }) => {
  await open(page)
  await signInAs(page, () => button(page, 'Continue with Google').click(), 'first@example.com')
  await makeAccount(page, 'First')
  const second = await page.context().newPage()
  await second.goto('/account')
  await expect(second.getByLabel('Name', { exact: true })).toHaveValue('First')
  await button(second, 'Sign out').click()
  await title(page, 'Sign in')
  await signInAs(second, () => button(second, 'Continue with Google').click(), 'second@example.com')
  await makeAccount(second, 'Second')
  await expect(page.getByText('second@example.com').first()).toBeVisible()
  await expect(page.getByText('first@example.com')).toHaveCount(0)
})

test('leaves nothing of somebody who does not want an account', async ({ page }) => {
  await open(page)
  await signInAs(page, () => button(page, 'Continue with Google').click(), 'young@example.com')
  await title(page, 'Create your account')
  expect(await atFirebase(page, 'young@example.com')).toBe(1)
  await button(page, 'I do not want an account').click()
  await expect(page.getByRole('status')).toContainText('No account was made')
  expect(await atFirebase(page, 'young@example.com')).toBe(0)
})

test('works without the server, and says so on the account page only', async ({ page }) => {
  await open(page)
  await signInAs(page, () => button(page, 'Continue with Google').click(), 'offline@example.com')
  await makeAccount(page, 'Offline')
  await page.route('**/api/**', route => route.abort())
  await page.goto('/account')
  await expect(page.getByRole('alert')).toContainText('The server cannot be reached')
  await page.goto('/examples/tangent')
  await expect(page.getByTestId('announcer')).toContainText(/done, \d+ objects/, { timeout: 45_000 })
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.unroute('**/api/**')
  await page.goto('/account')
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Offline')
})

test('loads Firebase and asks the server on the account page only', async ({ page }) => {
  const asked: string[] = []
  page.on('request', request => asked.push(request.url()))
  for (const path of ['/', '/boards', '/docs', '/board/new']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  }
  const isCloud = (url: string) => /\/api\/|firebase|google|127\.0\.0\.1/.test(url)
  expect(asked.filter(isCloud)).toEqual([])
  await stayHere(page.context())
  await page.goto('/account')
  await title(page, 'Sign in')
  expect(asked.some(url => /\/assets\/firebase.*\.js$/.test(url))).toBe(true)
})

test('serves files without the Worker, with the headers of the security model', async ({ page, request }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  const files = await page.evaluate(() => performance.getEntriesByType('resource').map(({ name }) => name).filter(name => name.startsWith(location.origin)))
  expect(files.length).toBeGreaterThan(3)
  // The headers of files come from a list of Cloudflare. An answer of the Worker has its own policy
  for (const path of [...files, '/', '/boards', '/board/some-id', '/examples/tangent', '/lessons/taylor', '/account']) {
    const answer = await request.get(path)
    expect([path, answer.status()]).toEqual([path, 200])
    expect(answer.headers()['content-security-policy'], path).toContain("script-src 'self' https://apis.google.com/js/api.js ")
    expect(answer.headers()['x-content-type-options']).toBe('nosniff')
    expect(answer.headers()['set-cookie']).toBeUndefined()
  }
  // A missing file is no page that the browser would keep as a script
  for (const path of ['/nothing', '/assets/old-version.js', '/account/more']) expect([path, (await request.get(path)).status()]).toEqual([path, 404])
  await page.goto('/nothing')
  await title(page, 'There is no page here')
  expect((await request.get('/api/nothing')).headers()['content-security-policy']).toBe("default-src 'none'; frame-ancestors 'none'")
})

test('runs Python from the sandbox origin, compressed and kept by the browser', async ({ page }) => {
  const refused: string[] = []
  page.on('console', message => { if (/Content Security Policy|refused/i.test(message.text())) refused.push(message.text()) })
  const wasm = page.waitForResponse(/pyodide\.asm\.wasm$/)
  await page.goto('/examples/tangent')
  const headers = (await wasm).headers()
  expect(headers['content-encoding']).toMatch(/gzip|br|zstd/)
  expect(headers['content-type']).toBe('application/wasm')
  expect(headers['cache-control']).toBe('public, max-age=31536000, immutable')
  expect(headers['content-security-policy']).toContain(`frame-ancestors ${new URL(page.url()).origin}`)
  await expect(page.getByTestId('announcer')).toContainText(/done, \d+ objects/, { timeout: 45_000 })
  expect(refused).toEqual([])
})

for (const colorScheme of ['light', 'dark'] as const) {
  test(`axe finds no problem on the account page in the ${colorScheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await open(page)
    await expectNoProblems(page, 'signing in')
    await signInAs(page, () => button(page, 'Continue with Google').click(), `axe-${colorScheme}@example.com`)
    await title(page, 'Create your account')
    await expectNoProblems(page, 'a new account')
    await makeAccount(page, 'Axe')
    await expectNoProblems(page, 'the account')
    await button(page, 'Delete my account').click()
    await expectNoProblems(page, 'deleting')
  })
}
