import { test as base, chromium, expect, type BrowserContext, type Page } from '@playwright/test'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export class Board {
  constructor(readonly page: Page) {}

  get editor() {
    return this.page.locator('textarea.code-editor-textarea')
  }

  async open() {
    await this.page.goto('/')
    await expect(this.page.getByText('Initializing Python runtime')).toBeHidden({ timeout: 45_000 })
  }

  async drawFrame() {
    await this.page.getByTitle('Draw Frame').click()
    await this.page.mouse.move(150, 180)
    await this.page.mouse.down()
    await this.page.mouse.move(350, 350)
    await this.page.mouse.move(600, 560)
    await this.page.mouse.up()
    await expect(this.page.getByRole('heading', { name: 'Frame Properties' })).toBeVisible()
  }

  async run(code: string) {
    await this.page.getByRole('button', { name: /^Code Editor/ }).click()
    await this.editor.fill(code)
    await this.page.getByRole('button', { name: 'Run', exact: true }).click()
  }

  /** The first frame as saved in local storage. */
  frame() {
    return this.page.evaluate(() => JSON.parse(localStorage.getItem('yudimath-workspace') ?? '{}').frames?.[0])
  }
}

export const test = base.extend<{ board: Board }, { profile: BrowserContext }>({
  // One browser profile per worker, kept between runs. Pyodide is about 19 MB, and this way
  // the browser takes it from its own cache instead of downloading it for every test.
  profile: [
    async ({ launchOptions }, use, workerInfo) => {
      const { viewport, baseURL } = workerInfo.project.use
      const folder = join(tmpdir(), 'yudimath-e2e', `${workerInfo.project.name}-${workerInfo.parallelIndex}`)
      const context = await chromium.launchPersistentContext(folder, { ...launchOptions, viewport, baseURL })
      await use(context)
      await context.close()
    },
    { scope: 'worker' },
  ],

  page: async ({ profile, baseURL }, use) => {
    const page = await profile.newPage()
    await page.goto(`${baseURL}/favicon.ico`)
    await page.evaluate(() => localStorage.clear())
    await use(page)
    await page.close()
  },

  board: async ({ page }, use) => {
    const pageErrors: string[] = []
    page.on('pageerror', error => pageErrors.push(error.message))
    await use(new Board(page))
    expect(pageErrors, 'uncaught errors in the page').toEqual([])
  },
})

export { expect }
