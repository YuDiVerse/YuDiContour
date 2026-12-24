import { test, expect, type Page, type Request } from '@playwright/test'
import { expectNoProblems } from './access'
import { button, newUser, secondDevice, title } from './account'
import { Board } from './fixtures'
import { signInAs } from './googleScript'

/** The boards of an account in real browsers, with the Worker and its database. Each test has its own user. */

/** Longer than the pause before a save. */
const SENT = { timeout: 30_000 }
const status = (page: Page) => page.getByRole('banner').getByRole('status')
const inAccount = (page: Page) => expect(status(page)).toHaveText('Saved in your account', SENT)
const nameField = (page: Page) => page.getByLabel('Name of the board')
const tile = (page: Page, name: string | RegExp) => page.getByRole('link', { name })
const more = (page: Page, name: string) => button(page, `More about ${name}`).click()

/** Makes a board with one frame, and waits until the account has it. */
async function newBoard(page: Page, name: string): Promise<string> {
  await page.goto('/board/new')
  const board = new Board(page)
  await board.drawFrame()
  await nameField(page).fill(name)
  await expect(page).toHaveURL(/\/board\/(?!new$)[\w-]+$/)
  await inAccount(page)
  return new URL(page.url()).pathname
}

/** The user looks at another tab for a moment, and what was changed is sent at once. */
const lookAway = (page: Page) => page.evaluate(async () => {
  for (const state of ['hidden', 'visible']) {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: state })
    document.dispatchEvent(new Event('visibilitychange'))
    await new Promise(resolve => setTimeout(resolve, 300))
  }
})

async function openVersions(page: Page) {
  await inAccount(page)
  await status(page).getByRole('button').click()
  await button(page, 'Older versions').click()
  await expect(page.getByRole('dialog', { name: 'Older versions' })).toBeVisible()
}

/** Both devices have the board and change its name, and the first one was faster. */
async function conflict(page: Page, other: Page, path: string) {
  await other.goto(path)
  await expect(nameField(other)).toHaveValue('Shared')
  await nameField(page).fill('From the first')
  await lookAway(page)
  await inAccount(page)
  await nameField(other).fill('From the second')
  await expect(other.getByRole('alert')).toContainText('Changed on another device too', SENT)
  await expect(status(other)).toContainText('Conflict')
}

test('two browsers that change the same board choose, and no change is lost', async ({ page, browser }) => {
  await newUser(page, 'both@example.com')
  const path = await newBoard(page, 'Shared')
  const other = await secondDevice(browser, page, 'both@example.com')
  await conflict(page, other, path)

  await button(other, 'Choose').click()
  const dialog = other.getByRole('dialog', { name: 'Which version do you want?' })
  await expect(dialog.locator('img')).toHaveCount(2)
  await expect(dialog).toContainText('“From the first”')
  await expect(dialog).toContainText('“From the second”')
  await button(other, 'Keep both').click()
  await expect(dialog).toBeHidden()
  await inAccount(other)
  await expect(nameField(other)).toHaveValue('From the second (copy)')

  // Both are on both devices
  for (const device of [page, other]) {
    await device.goto('/boards')
    await expect(tile(device, /From the first/)).toBeVisible()
    await expect(tile(device, /From the second \(copy\)/)).toBeVisible()
  }
  await other.context().close()
})

test('keeps mine and gives theirs back from the older versions', async ({ page, browser }) => {
  await newUser(page, 'mine@example.com')
  const path = await newBoard(page, 'Shared')
  const other = await secondDevice(browser, page, 'mine@example.com')
  await conflict(page, other, path)
  await status(other).getByRole('button').click()
  await button(other, 'Keep mine').click()
  await expect(other.getByRole('dialog')).toBeHidden()
  await inAccount(other)

  // The first device sees it when somebody looks at it again, or some seconds later when it has asked a moment ago
  await lookAway(page)
  await expect(nameField(page)).toHaveValue('From the second', SENT)
  await openVersions(page)
  await page.getByRole('dialog').getByRole('button', { name: /Go back to/ }).first().click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(nameField(page)).toHaveValue('From the first')
  await button(page, 'Undo').click()
  await expect(nameField(page)).toHaveValue('From the second')
  await other.context().close()
})

test('shows no older versions of a board that cannot open', async ({ page, browser }) => {
  await newUser(page, 'versions@example.com')
  await newBoard(page, 'Far away')
  const other = await secondDevice(browser, page, 'versions@example.com')
  await other.goto('/boards')
  await expect(tile(other, /Far away/)).toBeVisible()
  await other.route('**/api/boards/*', route => route.abort())
  await more(other, 'Far away')
  await button(other, 'Older versions').click()
  await expect(other.getByText('in your account and not in this browser yet')).toBeVisible()
  await expect(other).toHaveURL(/\/boards$/)
  await expect(other.getByRole('dialog')).toHaveCount(0)
})

test('changes made offline arrive when the connection is back', async ({ page, browser }) => {
  await newUser(page, 'offline-edits@example.com')
  const path = await newBoard(page, 'Before')
  await page.context().setOffline(true)
  await nameField(page).fill('On the train')
  await lookAway(page)
  await expect(status(page)).toHaveText('Offline, saved in this browser', SENT)
  await status(page).getByRole('button').click()
  await expect(page.getByRole('dialog', { name: 'The server cannot be reached' })).toBeVisible()
  await button(page, 'Close').click()
  await page.context().setOffline(false)
  await inAccount(page)
  const other = await secondDevice(browser, page, 'offline-edits@example.com')
  await other.goto(path)
  await expect(nameField(other)).toHaveValue('On the train')
  await other.context().close()
})

test('keeps changes and says what to do when the login in front of the page has ended', async ({ page }) => {
  await newUser(page, 'locked@example.com')
  await newBoard(page, 'Before')
  // As Cloudflare Access answers then
  await page.route('**/api/**', route => route.fulfill({ status: 302, headers: { location: 'https://login.example.com/' } }))
  await nameField(page).fill('After')
  await lookAway(page)
  await expect(status(page)).toHaveText('Login ended, saved in this browser', SENT)
  await status(page).getByRole('button').click()
  await page.unroute('**/api/**')
  await button(page, 'Reload the page').click()
  await expect(nameField(page)).toHaveValue('After')
  await inAccount(page)
})

test('sends a session of ten minutes with at most 40 saves', async ({ page }) => {
  await newUser(page, 'pace@example.com')
  await newBoard(page, 'Pace')
  await page.clock.install()
  await page.reload()
  await expect(nameField(page)).toHaveValue('Pace')
  const saves: string[] = []
  page.on('request', request => { if (request.method() === 'PUT' && !request.url().endsWith('/picture')) saves.push(request.url()) })
  // The clock of the page also ends a request that takes 15 seconds, so it must not run ahead of the real server
  const open = new Set<Request>()
  page.on('request', request => { if (request.url().includes('/api/')) open.add(request) })
  for (const end of ['requestfinished', 'requestfailed'] as const) page.on(end as 'requestfinished', request => { open.delete(request) })
  const wait = async () => {
    await page.clock.runFor(4000)
    await expect.poll(() => open.size, { intervals: [10], timeout: 10_000 }).toBe(0)
  }
  // A change every four seconds for ten minutes, so there never is a pause of five
  for (let change = 1; change <= 150; change++) {
    await nameField(page).fill(`Pace ${change}`)
    await wait()
  }
  for (let second = 0; second < 32; second += 4) await wait()
  await inAccount(page)
  test.info().annotations.push({ type: 'saves', description: String(saves.length) })
  expect(saves.length).toBeGreaterThan(5)
  expect(saves.length).toBeLessThanOrEqual(40)
})

test('has folders, a search, a list and a trash', async ({ page, browser }) => {
  await newUser(page, 'folders@example.com')
  await newBoard(page, 'Waves')
  await newBoard(page, 'Planes')
  await page.goto('/boards')
  await more(page, 'Waves')
  await page.getByLabel('Folder', { exact: true }).fill('Physics')
  await button(page, 'Move').click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.getByRole('group', { name: 'Folders' }).getByRole('button', { name: /Physics/ }).click()
  await expect(tile(page, /Waves/)).toBeVisible()
  await expect(tile(page, /Planes/)).toHaveCount(0)
  await page.getByRole('button', { name: /All boards/ }).click()

  await page.getByRole('searchbox', { name: 'Search by name' }).fill('plan')
  await expect(tile(page, /Waves/)).toHaveCount(0)
  await expect(tile(page, /Planes/)).toBeVisible()
  await page.getByRole('searchbox', { name: 'Search by name' }).fill('')
  await page.getByRole('radio', { name: 'List' }).check({ force: true })
  await expect(tile(page, /Waves/)).toContainText('Physics')

  await more(page, 'Waves')
  await page.getByLabel('Name', { exact: true }).fill('Oceans')
  await button(page, 'Rename').click()
  await expect(tile(page, /Oceans/)).toBeVisible()
  await more(page, 'Oceans')
  // It is the last thing that goes to the account
  const sent = page.waitForResponse(answer => answer.url().endsWith('/picture') && answer.request().method() === 'PUT', SENT)
  await button(page, 'Duplicate').click()
  await expect(tile(page, /Oceans \(copy\)/)).toBeVisible()

  await more(page, 'Planes')
  await button(page, 'Move to the trash').click()
  await expect(tile(page, /Planes/)).toHaveCount(0)
  await page.getByRole('button', { name: /Trash/ }).click()
  await expect(page.getByText('Goes away in 30 days')).toBeVisible()
  await button(page, 'Restore Planes').click()
  await expect(page.getByText('The trash is empty')).toBeVisible()
  await page.getByRole('button', { name: /All boards/ }).click()
  await more(page, 'Planes')
  await button(page, 'Move to the trash').click()
  await page.getByRole('button', { name: /Trash/ }).click()
  await button(page, 'Delete Planes for ever').click()
  await button(page, 'Delete for ever').click()
  await expect(page.getByText('The trash is empty')).toBeVisible()

  // Another device has the same, with the pictures
  await sent
  const other = await secondDevice(browser, page, 'folders@example.com')
  await other.goto('/boards')
  await expect(tile(other, 'Oceans').first().locator('img')).toBeVisible()
  await expect(tile(other, /Planes/)).toHaveCount(0)
  await other.context().close()
})

test('adds the boards that were made before, and takes them out of the browser when somebody signs out', async ({ page }) => {
  await page.goto('/board/new')
  const board = new Board(page)
  await board.drawFrame()
  await nameField(page).fill('From before')
  await board.saved()
  await page.goto('/boards')
  await expect(page.getByText('This board is only in this browser')).toBeVisible()
  await expectNoProblems(page, 'boards without an account')
  await page.getByRole('main').getByRole('link', { name: 'Sign in' }).click()
  await title(page, 'Sign in')
  await newUser(page, 'import@example.com')
  await page.goto('/boards')
  await expect(page.getByText('1 board is only in this browser')).toBeVisible()
  await button(page, 'Add to my account').click()
  await expect(page.getByText('only in this browser')).toHaveCount(0)
  await page.goto('/account')
  await expect(page.getByText('Your account has 1 board of 200')).toBeVisible()
  await button(page, 'Sign out').click()
  await title(page, 'Sign in')
  await expect(page.getByRole('status')).toContainText('You are signed out')
  expect(await board.stored()).toEqual([])
  await page.getByRole('link', { name: 'My boards' }).first().click()
  await expect(page.getByText('Your boards will be here')).toBeVisible()

  await page.goto('/account')
  await signInAs(page, () => button(page, 'Continue with Google').click(), 'import@example.com')
  await page.getByRole('link', { name: 'My boards' }).first().click()
  await tile(page, /From before/).click()
  await expect(nameField(page)).toHaveValue('From before')
  await expect.poll(async () => (await board.frames()).length).toBe(1)
})

test('does not open pictures and boards by their address', async ({ page }) => {
  await newUser(page, 'private@example.com')
  const pictured = page.waitForResponse(answer => answer.url().endsWith('/picture') && answer.request().method() === 'PUT', SENT)
  const path = await newBoard(page, 'Private')
  expect((await pictured).status()).toBe(200)
  const board = `/api${path.replace('/board/', '/boards/')}`
  for (const address of [`${board}/picture`, board, `${board}/versions`, '/api/boards']) {
    // With everything that the browser of the owner sends by itself
    expect([address, (await page.request.get(address)).status()]).toEqual([address, 401])
  }
})

for (const colorScheme of ['light', 'dark'] as const) {
  test(`axe finds no problem with the boards of an account in the ${colorScheme} theme`, async ({ page, browser }) => {
    const email = `axe-boards-${colorScheme}@example.com`
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await newUser(page, email)
    const path = await newBoard(page, 'Shared')
    const other = await secondDevice(browser, page, email)
    await other.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await conflict(page, other, path)
    await expectNoProblems(other, 'a conflict on the board')
    await button(other, 'Choose').click()
    await expect(button(other, 'Keep both')).toBeEnabled()
    await expectNoProblems(other, 'the choice')
    await button(other, 'Close').click()
    await other.goto('/boards')
    await expect(tile(other, /From the second/)).toContainText('Conflict')
    await expectNoProblems(other, 'the grid')
    await more(other, 'From the second')
    await expectNoProblems(other, 'the menu')
    await button(other, 'Close').click()
    await newBoard(other, 'Another')
    await other.goto('/boards')
    await other.getByRole('radio', { name: 'List' }).check({ force: true })
    await expectNoProblems(other, 'the list')
    await more(other, 'Another')
    await button(other, 'Move to the trash').click()
    await other.getByRole('button', { name: /Trash/ }).click()
    await expect(button(other, 'Restore Another')).toBeVisible()
    await expectNoProblems(other, 'the trash')
    await openVersions(page)
    await expect(page.getByText('There are none yet')).toBeVisible()
    await expectNoProblems(page, 'older versions')
    await other.context().close()
  })
}

test('fits on a phone', async ({ page }) => {
  await newUser(page, 'phone@example.com')
  await newBoard(page, 'A board with quite a long name for a small screen')
  await newBoard(page, 'Another')
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/boards')
  const isWide = () => page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  await expect(tile(page, /quite a long name/)).toBeVisible()
  expect(await isWide()).toBe(false)
  await page.getByRole('radio', { name: 'List' }).check({ force: true })
  expect(await isWide()).toBe(false)
  await more(page, 'Another')
  await button(page, 'Move to the trash').click()
  await page.getByRole('button', { name: /Trash/ }).click()
  await expect(button(page, 'Restore Another')).toBeVisible()
  expect(await isWide()).toBe(false)
})
