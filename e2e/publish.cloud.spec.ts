import { test, expect, type Page } from '@playwright/test'
import { expectNoProblems } from './access'
import { button, newUser, newVisitor } from './account'
import { Board, SLOW } from './fixtures'
import { Owner, sharedBoard } from './shares'

/** Sharing a board with the window of the app. What others can do with it is in `shared.cloud.spec.ts`. */

const window = (page: Page) => page.getByRole('dialog', { name: 'Share' })
const openWindow = async (page: Page) => {
  await button(page, 'Share').click()
  await expect(window(page)).toBeVisible()
}
const closeWindow = (page: Page) => window(page).getByRole('button', { name: 'Close' }).click()
const choose = (page: Page, who: string) => window(page).getByRole('radio', { name: who }).check({ force: true })
const linkIn = (page: Page) => window(page).getByLabel('Link', { exact: true })
const seenBy = (page: Page, text: string) => expect(button(page, `Seen by: ${text}`)).toBeVisible()
const drawn = (page: Page) => expect(page.locator('.board-canvas[data-drawn]')).toBeVisible(SLOW)

async function newBoard(page: Page, name: string, code: string): Promise<Board> {
  const board = new Board(page)
  await board.open()
  await board.drawFrame()
  await page.getByLabel('Name of the board').fill(name)
  await board.run(code)
  await board.done(SLOW)
  return board
}

test('shares a board as it is, and later changes only when they are sent', async ({ page, browser }) => {
  // Python starts for two people, again and again, while all other checks use the processor
  test.setTimeout(90_000)
  await newUser(page, `publisher-${Date.now()}@example.com`)
  const board = await newBoard(page, 'My curve', 'plot(lambda x: x, -3, 3)')
  await openWindow(page)
  await choose(page, 'With the link')
  await window(page).getByLabel('What it shows, in a sentence or two').fill('A straight line')
  await expectNoProblems(page, 'the window')
  await button(page, 'Share with a link').click()
  await expect(linkIn(page)).toHaveValue(/\/s\/[\w-]{24}$/, SLOW)
  const address = await linkIn(page).inputValue()
  await expect(window(page)).toContainText('it has not changed since then')
  await closeWindow(page)
  await seenBy(page, 'With the link')

  const visitor = await newVisitor(browser, page)
  await visitor.goto(address)
  await expect(visitor).toHaveTitle('My curve · Contour')
  await expect(visitor.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
  await drawn(visitor)
  await expect(visitor.locator('meta[property="og:description"]')).toHaveAttribute('content', 'A straight line')
  // Messengers show this picture beside the link
  const card = await visitor.request.get(`/api/public/boards/${address.split('/').pop()}/card`)
  expect(card.headers()['content-type']).toBe('image/jpeg')
  expect(await visitor.evaluate(async bytes => {
    const picture = await createImageBitmap(new Blob([new Uint8Array(bytes)]))
    return [picture.width, picture.height]
  }, [...await card.body()])).toEqual([1200, 630])

  // The owner goes on, and nobody sees it
  await board.run('plot(lambda x: x, -3, 3)\ndraw([1, 2])')
  await board.done(SLOW)
  await visitor.reload()
  await drawn(visitor)
  await expect(visitor.getByText(/vector/i)).toHaveCount(0)
  await page.getByLabel('Name of the board').fill('Another name')
  await openWindow(page)
  await expect(window(page)).toContainText('without your later changes')
  // A messenger shows the name that was shared
  await expect(window(page).getByRole('figure')).toContainText('My curve')
  await button(page, 'Update shared version').click()
  await expect(window(page)).toContainText('it has not changed since then', SLOW)
  await expect(linkIn(page)).toHaveValue(address)
  await expect(window(page).getByRole('figure')).toContainText('Another name')
  // The old picture can be there for a minute
  await expect.poll(async () => {
    await visitor.reload()
    await drawn(visitor)
    return visitor.getByText(/vector/i).count()
  }, SLOW).toBeGreaterThan(0)

})

test('replaces the link of a board, and takes it away', async ({ page, browser }) => {
  await newUser(page, `replacer-${Date.now()}@example.com`)
  await newBoard(page, 'My curve', 'plot(lambda x: x, -3, 3)')
  await openWindow(page)
  await choose(page, 'With the link')
  await button(page, 'Share with a link').click()
  await expect(linkIn(page)).toHaveValue(/\/s\/[\w-]{24}$/, SLOW)
  const address = await linkIn(page).inputValue()
  const visitor = await newVisitor(browser, page)
  expect((await visitor.goto(address))!.status()).toBe(200)

  // Without a click. The picture is the one that a messenger gets
  await expect(window(page).getByRole('textbox', { name: 'Code for your own page' })).toHaveValue(/^<iframe src="[^"]+\/embed\/[\w-]{24}" title="My curve"/)
  const preview = window(page).getByRole('figure', { name: 'In a messenger it looks like this' })
  await expect(preview).toContainText('My curve')
  await expect.poll(() => preview.getByRole('img').evaluate((image: HTMLImageElement) => [image.complete, image.naturalWidth, image.naturalHeight])).toEqual([true, 1200, 630])
  await expectNoProblems(page, 'the window of a shared board')
  await window(page).getByText('Replace the link', { exact: true }).click()
  await button(page, 'Make a new link').click()
  await expect(linkIn(page)).not.toHaveValue(address)
  const next = await linkIn(page).inputValue()
  expect((await visitor.goto(address))!.status()).toBe(404)
  expect((await visitor.goto(next))!.status()).toBe(200)
  await choose(page, 'Only me')
  await button(page, 'Make it private').click()
  await expect(linkIn(page)).toHaveCount(0)
  await closeWindow(page)
  await expect(button(page, 'Seen by: With the link')).toHaveCount(0)
  expect((await visitor.goto(next))!.status()).toBe(404)
})

test('warns of a key before anybody else sees it', async ({ page }) => {
  await newUser(page, `careless-${Date.now()}@example.com`)
  await newBoard(page, 'With a key', "api_key = 'sk-ant-api03-abcdefghijklmnop1234'\nplot(lambda x: x, -3, 3)")
  await openWindow(page)
  await choose(page, 'Everybody')
  await expect(window(page)).toContainText('has text that looks like a key or a password')
  await expect(button(page, 'Make it public')).toBeDisabled()
  await expectNoProblems(page, 'the warning')
  await window(page).getByLabel('Share it all the same').check()
  await window(page).getByLabel('Subject').selectOption('Calculus')
  await button(page, 'Make it public').click()
  await expect(window(page)).toContainText('It waits until an administrator has looked at it', SLOW)
  await closeWindow(page)
  await seenBy(page, 'Everybody')

  await page.goto('/boards')
  await expect(page.getByRole('link', { name: /With a key.*Everybody/ })).toBeVisible()
  await button(page, 'More about With a key').click()
  await button(page, 'Make it private').click()
  await expect(page.getByRole('link', { name: /With a key.*Everybody/ })).toHaveCount(0)
})

test('opens the window for the board that was chosen in the list', async ({ page }) => {
  await newUser(page, `chooser-${Date.now()}@example.com`)
  for (const name of ['Not shared', 'Shared one']) {
    await page.goto('/board/new')
    await new Board(page).drawFrame()
    await page.getByLabel('Name of the board').fill(name)
    await expect(page.getByRole('banner').getByRole('status')).toHaveText('Saved in your account', SLOW)
  }
  await openWindow(page)
  await choose(page, 'With the link')
  await button(page, 'Share with a link').click()
  await expect(linkIn(page)).toHaveValue(/\/s\//, SLOW)
  // What others see can be sent again without a change, for example with a newer picture
  await expect(button(page, 'Update shared version')).toBeVisible()
  await closeWindow(page)

  // The app still has the last board when the window opens
  await page.getByRole('link', { name: 'My boards' }).click()
  await button(page, 'More about Not shared').click()
  await button(page, 'Seen by: only you').click()
  await expect(window(page).getByRole('radio', { name: 'Only me' })).toBeChecked()
  await expect(page.getByLabel('Name of the board')).toHaveValue('Not shared')
  await expect(linkIn(page)).toHaveCount(0)
})

test('says before the fourth shared board that three are the most, and makes room in the window', async ({ page, browser }) => {
  const email = `sharer-${Date.now()}@example.com`
  await newUser(page, email)
  const owner = await Owner.signIn(email)
  const links: string[] = []
  for (const name of ['First', 'Second', 'Third']) links.push((await owner.share(sharedBoard(name, [{ code: 'draw([1, 1])' }]))).link)
  const { boards } = await owner.must<{ boards: { id: string; title: string }[] }>('GET', '/boards')
  await owner.must('PATCH', `/boards/${boards.find(({ title }) => title === 'Second')!.id}`, { isDeleted: true })

  await page.goto('/board/new')
  await new Board(page).drawFrame()
  await page.getByLabel('Name of the board').fill('Fourth')
  await expect(page.getByRole('banner').getByRole('status')).toHaveText('Saved in your account', SLOW)
  await openWindow(page)
  await choose(page, 'With the link')
  await expect(window(page).getByText('An account can share 3 boards at a time, and you share 3 now.')).toBeVisible()
  const list = window(page).getByRole('list', { name: 'Boards that you share' })
  await expect(list.getByRole('listitem')).toHaveCount(3)
  await expect(button(page, 'Share with a link')).toBeDisabled()
  await expectNoProblems(page, 'the window without room')
  await page.screenshot({ path: test.info().outputPath('no-room.png') })

  // One in the trash takes a place too
  await expect(list).toContainText('Second (in the trash)')
  await button(page, 'Make it private: Second').click()
  await expect(window(page).getByText('and you share 2 now.')).toBeVisible()
  await button(page, 'Share with a link').click()
  await expect(linkIn(page)).toHaveValue(/\/s\//, SLOW)
  const visitor = await newVisitor(browser, page)
  expect((await visitor.request.get(`/api/public/boards/${links[0]}`)).status()).toBe(200)
  expect((await visitor.request.get(`/api/public/boards/${links[1]}`)).status()).toBe(404)
})

test('without an account the window says what one is for', async ({ page }) => {
  await page.goto('/board/new')
  await openWindow(page)
  await expect(window(page).getByRole('link', { name: 'Sign in' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Seen by/ })).toHaveCount(0)
})

test('asks before it shares data, and a visitor runs the code with it', async ({ page, browser }) => {
  test.setTimeout(90_000)
  await newUser(page, `data-${Date.now()}@example.com`)
  const board = new Board(page)
  await board.open()
  await board.tools.getByRole('button', { name: 'Data' }).click()
  await page.getByLabel('Data file').setInputFiles({ name: 'salaries.csv', mimeType: 'text/csv', buffer: Buffer.from('age,pay\n30,4100\n40,5200\n50,6300\n') })
  await button(page, 'Add to the board').click()
  await expect(page.getByTestId('announcer')).toContainText('salaries: done', SLOW)

  await openWindow(page)
  await choose(page, 'With the link')
  const withData = window(page).getByRole('checkbox', { name: 'Share the data too' })
  await expect(withData).not.toBeChecked()
  await expect(window(page)).toContainText('“salaries” with 3 rows. Everybody with the link can then copy all of it.')
  await button(page, 'Share with a link').click()
  await expect(linkIn(page)).toHaveValue(/\/s\/[\w-]{24}$/, SLOW)
  const address = await linkIn(page).inputValue()
  const data = `/api/public/boards/${address.split('/').pop()}/data`

  // The picture is there, and the data is not. The visitor hears why the code cannot run
  const visitor = await newVisitor(browser, page)
  await visitor.goto(address)
  await drawn(visitor)
  expect((await visitor.request.get(data)).status()).toBe(404)
  await visitor.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(visitor.getByTestId('announcer')).toContainText('There is no data with the name "salaries"', SLOW)

  await withData.check()
  await button(page, 'Update shared version').click()
  await expect(window(page)).toContainText('it has not changed since then', SLOW)
  expect((await visitor.request.get(data)).status()).toBe(200)
  // The old copy can be there for a minute
  await expect(async () => {
    await visitor.reload()
    await drawn(visitor)
    await visitor.getByRole('button', { name: 'Run', exact: true }).click()
    await expect(visitor.getByTestId('announcer')).toContainText('salaries: done', { timeout: 20_000 })
  }).toPass({ timeout: 60_000 })
})
