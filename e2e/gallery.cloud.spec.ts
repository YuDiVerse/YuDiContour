import { test, expect, type Page } from '@playwright/test'
import { expectNoProblems } from './access'
import { button, newUser, open, title } from './account'
import { signInAs } from './googleScript'
import { ADMIN, Owner, sharedBoard } from './shares'

/** The gallery and the page of the administrators. Other tests share boards meanwhile, so each one looks for its own. */

const SCRIPT = '<img src=x onerror="window.hacked=1"><script>window.hacked=1</script>'
const frame = { name: 'Arrow', scene: [{ type: 'vector' as const, start: [0, 0, 0] as [number, number, number], end: [1, 2, 0] as [number, number, number], color: '#3b82f6' }] }
const tile = (page: Page, name: string) => page.getByRole('main').getByRole('link', { name })
const search = (page: Page, words: string) => page.getByLabel('Search by title').fill(words)

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the gallery finds public boards, and no others, in the ${colorScheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme })
    const owner = await Owner.signIn(`gallery-${colorScheme}@example.com`)
    const mine = `Zebra ${colorScheme}`
    const { link } = await owner.publish(sharedBoard(`${mine} one`, [frame]), { subject: 'Geometry', about: 'An arrow in the plane' })
    await owner.publish(sharedBoard(`${mine} two`, [frame]), { subject: 'Physics' })
    await owner.share(sharedBoard(`${mine} waits`, [frame]), { visibility: 'public' })
    // An account can share three
    const other = await Owner.signIn(`gallery-link-${colorScheme}@example.com`)
    await other.share(sharedBoard(`${mine} by link`, [frame]))

    await page.goto('/')
    await page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: 'Gallery' }).click()
    await title(page, 'Gallery')
    await search(page, mine.toUpperCase())
    await expect(tile(page, mine)).toHaveCount(2)
    await expect(tile(page, `${mine} one`)).toContainText('An arrow in the plane')
    await expect.poll(() => tile(page, `${mine} one`).locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
    await expectNoProblems(page, 'the gallery')
    await button(page, 'Physics').click()
    await expect(tile(page, mine)).toHaveCount(1)
    await search(page, 'nothing has this name')
    await expect(page.getByText('No board fits.')).toBeVisible()
    await button(page, 'All subjects').click()
    await search(page, mine)
    await tile(page, `${mine} one`).click()
    await expect(page).toHaveURL(`/s/${link}`)
    await expect(page.locator('.board-canvas[data-drawn]')).toBeVisible()
  })
}

test('the gallery says when it cannot be reached, and forgets that when it can', async ({ page }) => {
  let isOff = true
  await page.route('**/api/public/boards?*', route => (isOff && route.request().url().includes('Algebra') ? route.abort() : route.continue()))
  await page.goto('/gallery')
  await button(page, 'Algebra').click()
  await expect(page.getByRole('alert')).toContainText('The server cannot be reached')
  isOff = false
  await button(page, 'Other').click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await button(page, 'Algebra').click()
  await expect(button(page, 'Algebra')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('main').getByRole('status')).not.toHaveText('Loading…')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('text of a stranger is only text in the gallery', async ({ page }) => {
  const owner = await Owner.signIn('hostile-gallery@example.com')
  await owner.publish(sharedBoard(`Quokka ${SCRIPT}`, [frame]), { about: SCRIPT })
  await owner.publish(sharedBoard(`Quokka${'W'.repeat(80)}`, [frame]), { about: 'W'.repeat(300) })
  await page.goto('/gallery')
  await search(page, 'quokka')
  await expect(tile(page, 'Quokka')).toHaveCount(2)
  await expect(tile(page, SCRIPT)).toContainText(SCRIPT)
  await page.waitForTimeout(300)
  expect(await page.evaluate(() => 'hacked' in window)).toBe(false)
  await expect(page.locator('main img[src="x"], main script')).toHaveCount(0)
  // A long word makes no page wider
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  }
})

test('an administrator approves, hides and blocks', async ({ page, request }) => {
  const owner = await Owner.signIn('watched@example.com')
  await Owner.signIn(ADMIN)
  const { link } = await owner.share(sharedBoard(`Okapi ${SCRIPT}`, [frame]), { visibility: 'public', about: SCRIPT })
  const statusOf = async (path = `/s/${link}`) => (await request.get(path)).status()
  await request.post(`/api/public/boards/${link}/report`, { data: { reason: 'offensive', text: `Look ${SCRIPT}` } })

  await open(page)
  await signInAs(page, () => button(page, 'Continue with Google').click(), ADMIN)
  await page.getByRole('link', { name: 'Open the administration' }).click()
  const row = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Okapi' }) })
  const press = (name: string) => row.getByRole('button', { name }).click()
  await expect(row.getByRole('list', { name: 'Reports' })).toContainText(`It is offensive or hateful, just now: Look ${SCRIPT}`)
  // How full it is stands there without a click, and says what is missing. Here nobody has a token of Cloudflare
  const storage = page.getByRole('list', { name: 'Storage' })
  await expect(storage.getByRole('progressbar', { name: 'Database' })).toBeVisible()
  await expect(storage).toContainText(/MB of 500 MB used, .*%.*MB free/)
  await expect(storage).toContainText('Step 15 in docs/accounts.md')
  await expect(page.getByRole('list', { name: 'Accounts' }).getByRole('listitem').first()).toContainText(/MB database, .* MB files/)
  await page.getByRole('button', { name: 'Show the numbers' }).click()
  await expect(page.getByText('accounts', { exact: true })).toBeVisible()
  await expectNoProblems(page, 'the administration')
  expect(await page.evaluate(() => 'hacked' in window)).toBe(false)

  // Each of the three can show something else
  for (const where of ['In the light theme', 'In the dark theme', 'In messengers']) await expect(row.getByRole('img', { name: where })).toBeVisible()
  await press('Approve')
  await expect(row).toContainText('In the gallery')
  const inGallery = async () => (await (await request.get('/api/public/boards?q=okapi')).json() as { boards: unknown[] }).boards.length
  expect(await inGallery()).toBe(1)
  await press('Hide')
  await expect(row).toContainText('Hidden')
  expect(await statusOf()).toBe(404)
  expect(await inGallery()).toBe(0)
  await press('Show it again')
  await expect(row).toContainText('Waits for the gallery')
  expect(await statusOf()).toBe(200)
  await press('Block the account')
  await expect(row).toHaveCount(0)
  expect(await statusOf()).toBe(404)
  await page.getByRole('button', { name: 'Unblock: Eve' }).click()
  await expect(row).toBeVisible()
  expect(await statusOf()).toBe(200)

  await press('Remove the reports')
  await expect(row.getByRole('list', { name: 'Reports' })).toHaveCount(0)
})

test('both bars of the storage have their numbers, and say when it gets full', async ({ page }) => {
  await Owner.signIn(ADMIN)
  const MB = 1024 * 1024
  // What Cloudflare measures is not on this computer
  await page.route('**/api/admin/storage', route => route.fulfill({ json: { databaseBytes: 120 * MB, fileBytes: 8400 * MB, hasMore: false, accounts: [
    { id: 'a', uid: 'Xk3pQ9vT2mLrWs8YbN5cHd7JfGa1', name: 'Ada', database: 12 * MB, files: 180 * MB }, ...Array.from({ length: 14 }, (_, index) => ({ id: `${index}`, uid: `uid-${index}`, name: index === 13 ? '' : `Eve ${index}`, database: 0, files: 0 })),
  ] } }))
  await open(page)
  await signInAs(page, () => button(page, 'Continue with Google').click(), ADMIN)
  await page.goto('/admin')
  const storage = page.getByRole('list', { name: 'Storage' })
  await expect(storage).toContainText('120 MB of 500 MB used, 24%')
  await expect(storage).toContainText('380 MB free')
  await expect(storage).toContainText('8.4 GB of 10.0 GB used, 84%')
  await expect(storage).toContainText('1.6 GB free')
  await expect(storage).toContainText('Nearly full. At the limit each more GB costs about two cents a month.')
  await expect(storage.getByRole('progressbar')).toHaveCount(2)
  const accounts = page.getByRole('list', { name: 'Accounts' })
  await expect(accounts.getByRole('listitem')).toHaveCount(10)
  await expect(accounts.getByRole('listitem').first()).toContainText('AdaXk3pQ9vT2mLrWs8YbN5cHd7JfGa112 MB database, 180 MB files')
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await button(page, 'Copy UID: Ada').click()
  await expect(button(page, 'Copied: Ada')).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Xk3pQ9vT2mLrWs8YbN5cHd7JfGa1')
  await button(page, 'Show all 15 accounts').click()
  await expect(accounts.getByRole('listitem')).toHaveCount(15)
  await expect(accounts.getByRole('listitem').last()).toContainText('No nameuid-13')
  await accounts.scrollIntoViewIfNeeded()
  await page.screenshot({ path: test.info().outputPath('accounts.png') })
  await page.setViewportSize({ width: 390, height: 800 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  await accounts.evaluate(list => list.scrollIntoView({ block: 'center' }))
  await accounts.evaluate(list => window.scrollTo(0, window.scrollY + list.getBoundingClientRect().top - 260))
  await page.screenshot({ path: test.info().outputPath('accounts-phone.png') })
  await expectNoProblems(page, 'the storage')
})

test('the page of the administrators has nothing for others, and its switch asks for everything', async ({ page }) => {
  await page.goto('/admin')
  await expect(page.getByText('There is nothing here for you.')).toBeVisible()
  await newUser(page, 'curious@example.com')
  await expect(page.getByRole('link', { name: 'Open the administration' })).toHaveCount(0)
  await page.goto('/admin')
  await expect(page.getByText('There is nothing here for you.')).toBeVisible()

  // The switch is one for all, and other tests share boards now. So the answers are made here
  let isPublicOff = false
  await page.route('**/api/admin', async (route, asked) => {
    if (asked.method() === 'PATCH') ({ isPublicOff } = asked.postDataJSON() as { isPublicOff: boolean })
    await route.fulfill({ json: { isPublicOff, boards: [], blocked: [] } })
  })
  await page.reload()
  await button(page, 'Turn off all shared boards').click()
  await expect(page.getByText('All shared boards are turned off.')).toBeVisible()
  await button(page, 'Turn all shared boards on again').click()
  await expect(page.getByText('All shared boards are turned off.')).toBeHidden()
})
