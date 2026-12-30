// `npm run check:preview`: opens the preview in a real browser. It looks whether the login keeps strangers out, whether
// Python runs and whether the window for signing in opens. It signs nobody in and stores nothing.
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { PLACES } from './places.ts'
import { isLogin, passLogin, readToken, TOKEN_FILE } from './previewLogin.ts'

const { app, sandbox, firebase } = PLACES.preview
const token = readToken(fileURLToPath(new URL('..', import.meta.url)))
const failed: string[] = []
const say = (isGood: boolean, what: string) => {
  console.log(`${isGood ? 'good ' : 'WRONG'} ${what}`)
  if (!isGood) failed.push(what)
}

const stranger = await fetch(app, { redirect: 'manual' })
const isClosed = isLogin(stranger.status, stranger.headers.get('location'))
if (isClosed && !token) {
  console.error(`The preview is behind its login, and ${TOKEN_FILE} is missing. docs/accounts.md says how to get it.`)
  process.exit(1)
}
if (isClosed) say(true, 'somebody without a login does not see the app')
else if (token) say(false, 'somebody without a login does not see the app')
else console.log('note  the preview is open for everybody. docs/accounts.md says how to close it')

const browser = await chromium.launch()
try {
  const context = await browser.newContext()
  if (token) await passLogin(context, app, token)
  const page = await context.newPage()
  await page.goto(`${app}/examples/tangent`)
  const isDrawn = await page.getByTestId('announcer').filter({ hasText: /done, \d+ object/ }).waitFor({ state: 'attached', timeout: 90_000 }).then(() => true, () => false)
  say(isDrawn, `Python runs, from ${sandbox}`)

  await page.goto(`${app}/account`)
  const opening = page.waitForEvent('popup', { timeout: 20_000 })
  opening.catch(() => {})
  await page.getByRole('button', { name: 'Continue with Google' }).click({ timeout: 20_000 }).catch(() => {})
  const isOpen = await opening.then(async popup => {
    await popup.waitForURL(url => url.hostname === 'accounts.google.com' || url.hostname === firebase.domain, { timeout: 20_000 })
    return true
  }).catch(() => false)
  say(isOpen, 'the window for signing in with Google opens')
} finally {
  await browser.close()
}
if (failed.length > 0) {
  console.error(`\nNot right: ${failed.join(', ')}`)
  process.exit(1)
}
