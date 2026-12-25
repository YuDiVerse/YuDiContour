import { expect, type Browser, type Page } from '@playwright/test'
import { signInAs, stayHere } from './googleScript.ts'

/** Signing in on the account page, for the tests with the whole cloud. */

export const title = (page: Page, name: string) => expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

export async function open(page: Page) {
  const others = await stayHere(page.context())
  await page.goto('/account')
  await title(page, 'Sign in')
  return others
}

export async function makeAccount(page: Page, name: string) {
  await title(page, 'Create your account')
  await page.getByLabel('Your name').fill(name)
  await page.getByLabel('I am 18 or older').check()
  await button(page, 'Create account').click()
  await expect(page.getByRole('heading', { name: 'Ways to sign in' })).toBeVisible()
}

/** Another browser, which knows nothing of the first one. */
export async function newVisitor(browser: Browser, page: Page) {
  const context = await browser.newContext({ baseURL: new URL(page.url()).origin })
  await stayHere(context)
  return context.newPage()
}

const withGoogle = (page: Page, email: string) => signInAs(page, () => button(page, 'Continue with Google').click(), email)

export async function newUser(page: Page, email: string) {
  await open(page)
  await withGoogle(page, email)
  await makeAccount(page, 'Ada')
}

/** The same user in another browser. */
export async function secondDevice(browser: Browser, page: Page, email: string) {
  const other = await newVisitor(browser, page)
  await other.goto('/account')
  await withGoogle(other, email)
  await expect(other.getByLabel('Name', { exact: true })).toHaveValue('Ada')
  return other
}
