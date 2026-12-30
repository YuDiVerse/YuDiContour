import { expect, test, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { packContent } from '../src/core/board/content'
import { expectNoProblems } from './access'
import { newUser } from './account'
import { Board, boardFile, SLOW } from './fixtures'
import { Owner, sharedBoard } from './shares'

/** An account has 25 boards. In a browser, with the Worker and its database. */

const FULL = 25
const ask = (page: Page) => page.getByRole('dialog', { name: 'Your account is full' })

/** A new account with this many boards, and one link to a board of somebody else. */
async function fill(page: Page, email: string, count: number): Promise<Owner> {
  await newUser(page, email)
  const owner = await Owner.signIn(email)
  const board = sharedBoard('', [{ name: 'Arrow', code: 'draw([2, 1])' }]).board
  await Promise.all(Array.from({ length: count }, async (_, index) => {
    const id = randomUUID()
    await owner.must('PUT', `/boards/${id}?base=0&session=${randomUUID()}`, await packContent({ board: { ...board, id, settings: { name: `Board ${index + 1}`, gridStep: 1 } }, finished: [], foreign: [] }))
  }))
  return owner
}
const countOf = async (owner: Owner) => {
  const { boards } = await owner.must<{ boards: { deletedAt: number | null }[] }>('GET', '/boards')
  return boards.filter(({ deletedAt }) => deletedAt === null).length
}

test('asks before the 26th board of an account, for every way to one, and goes on after one went into the trash', async ({ page }) => {
  const owner = await fill(page, 'full@example.com', FULL)
  const other = await Owner.signIn('shared-one@example.com')
  const { link } = await other.share(sharedBoard('Of somebody else', [{ code: 'draw([1, 1])' }]))
  const board = new Board(page)
  const start = (name: string) => () => page.getByRole('list').getByRole('link', { name, exact: true }).click()
  const ways: [string, () => Promise<unknown>][] = [
    ['an empty board', start('Empty board')],
    ['a tool', start('A function')],
    ['a file', async () => { await board.chooseFile(JSON.stringify(boardFile([]))); await page.getByRole('button', { name: 'Open as a new board' }).click() }],
    ['a second one of the same', async () => { await page.getByRole('button', { name: 'More about Board 1', exact: true }).click(); await page.getByRole('button', { name: 'Duplicate' }).click() }],
  ]
  await page.goto('/boards')
  await expect(page.getByText(`Your account has ${FULL} of ${FULL} boards.`)).toBeVisible()
  for (const [name, go] of ways) {
    await go()
    await expect(ask(page), name).toBeVisible()
    if (name === 'an empty board') await expectNoProblems(page, 'the question for an account')
    await ask(page).getByRole('button', { name: 'Not now' }).click()
    await expect(page.getByRole('dialog'), name).toHaveCount(0)
    await expect(page, name).toHaveURL(/\/boards$/)
  }

  // From the page of a shared board, in a browser that has never seen the boards of the account
  await page.goto(`/s/${link}`)
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const opening = indexedDB.open('yudimath')
    opening.onsuccess = () => {
      const work = opening.result.transaction(['boards', 'cloud'], 'readwrite')
      for (const name of ['boards', 'cloud']) work.objectStore(name).clear()
      work.oncomplete = () => { opening.result.close(); resolve() }
      work.onerror = () => reject(work.error)
    }
  }))
  await page.getByRole('button', { name: 'Copy to my boards' }).click()
  await expect(ask(page)).toBeVisible()
  await expectNoProblems(page, 'the question on the page of a shared board')
  await expect(page).toHaveURL(new RegExp(`/s/${link}$`))
  expect(await countOf(owner)).toBe(FULL)

  // A lesson can be read all the same
  await page.goto('/lessons/derivative')
  await expect(page.getByTestId('announcer')).toContainText('done', SLOW)
  await page.getByRole('region', { name: /^Lesson/ }).getByRole('button', { name: 'Next' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await board.tools.getByRole('button', { name: 'Function' }).click()
  await ask(page).getByRole('button', { name: 'To the trash: Board 7' }).click()
  await expect(page.getByRole('dialog', { name: 'There is room now' })).toBeVisible()
  await page.getByRole('button', { name: 'OK', exact: true }).click()
  await page.getByLabel('Name of the board').fill('My lesson')
  await expect(page).toHaveURL(/\/board\/[\w-]+$/)
  await expect(page.getByRole('banner').getByRole('status')).toHaveText('Saved in your account', { timeout: 30_000 })
  expect(await countOf(owner)).toBe(FULL)
})

test('a guest with two boards cannot copy a shared one, and is told why', async ({ page }) => {
  const owner = await Owner.signIn('to-copy@example.com')
  const { link } = await owner.share(sharedBoard('To copy', [{ code: 'draw([1, 1])' }]))
  const board = new Board(page)
  for (let count = 1; count <= 2; count++) {
    await page.goto(`/s/${link}`)
    await page.getByRole('button', { name: 'Copy to my boards' }).click()
    await expect(page).toHaveURL(/\/board\/[\w-]+$/)
    await expect.poll(async () => (await board.stored()).length).toBe(count)
  }
  await page.goto(`/s/${link}`)
  await page.getByRole('button', { name: 'Copy to my boards' }).click()
  const dialog = page.getByRole('dialog', { name: 'You have 2 boards already' })
  await expect(dialog.getByRole('link', { name: 'Sign in' })).toBeVisible()
  await expectNoProblems(page, 'the question for a guest on a shared board')
  expect(await board.stored()).toHaveLength(2)
})

test('offers older versions to nobody without an account, also when the sign-in has ended', async ({ page }) => {
  const owner = await fill(page, 'signs-out@example.com', 1)
  const board = new Board(page)
  await page.goto('/boards')
  const row = page.getByRole('button', { name: 'More about Board 1' })
  const versions = page.getByRole('button', { name: /[Oo]lder versions/ })
  await row.click()
  await expect(versions).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await page.getByRole('link', { name: /Board 1/ }).click()
  await board.ready()
  const address = page.url()
  const properties = async () => {
    const panel = page.getByRole('button', { name: 'Panel', exact: true })
    if (await panel.getAttribute('aria-expanded') === 'false') await panel.click()
    await board.tab('Properties')
  }
  const status = page.getByRole('banner').getByRole('status')

  await properties()
  await expect(versions).toBeVisible()

  // The browser still has the board, and Firebase does not know the person any more. The next page finds out
  await page.goto('/boards')
  await page.evaluate(() => new Promise(resolve => { indexedDB.deleteDatabase('firebaseLocalStorageDb').onblocked = resolve; setTimeout(resolve, 500) }))
  await page.goto('/boards')
  await expect(page.getByText('You are signed out, so nothing is sent')).toBeVisible()
  await row.click()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Duplicate' })).toBeVisible()
  await expect(versions).toHaveCount(0)
  await page.goto(address)
  await board.ready()
  await properties()
  await expect(page.getByLabel('Name of the board')).toHaveValue('Board 1')
  await expect(versions).toHaveCount(0)
  await status.getByRole('button').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(versions).toHaveCount(0)
  expect(await countOf(owner)).toBe(1)

  // Somebody who never had one
  await page.evaluate(() => localStorage.clear())
  await page.goto('/board/new')
  await board.drawFrame()
  await board.saved()
  await properties()
  await expect(versions).toHaveCount(0)
  await page.goto('/boards')
  await page.getByRole('button', { name: /^More about/ }).first().click()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Duplicate' })).toBeVisible()
  await expect(versions).toHaveCount(0)
})
