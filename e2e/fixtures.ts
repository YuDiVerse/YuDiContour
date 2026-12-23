import { test as base, chromium, expect, type BrowserContext, type Page } from '@playwright/test'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

interface StoredBoard {
  updatedAt: number
  board: { settings: { name: string }; frames: { mode: string; code: string }[] }
}

export class Board {
  // Not in the short form, because `npm run bench` uses this class in Node, which only removes types
  readonly page: Page
  constructor(page: Page) { this.page = page }

  get editor() {
    return this.page.locator('textarea.code-editor-textarea')
  }

  async open() {
    await this.page.goto('/')
    await expect(this.page.getByTestId('loading')).toBeHidden({ timeout: 45_000 })
  }

  async drawFrame() {
    await this.page.getByTitle('Draw Frame').click()
    await this.page.mouse.move(300, 180)
    await this.page.mouse.down()
    await this.page.mouse.move(500, 350)
    await this.page.mouse.move(750, 560)
    await this.page.mouse.up()
    await expect(this.page.getByRole('heading', { name: 'Frame Properties' })).toBeVisible()
  }

  async run(code: string) {
    await this.page.getByRole('button', { name: /^Code Editor/ }).click()
    await this.editor.fill(code)
    await this.page.getByRole('button', { name: 'Run', exact: true }).click()
  }

  /** Opens a board as a file from the user. Its code waits for `runAll`. */
  async openFile(file: object) {
    await this.page.getByLabel('Board file').setInputFiles({ name: 'board.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) })
    await this.page.getByRole('button', { name: 'Open as a new board' }).click()
  }

  runAll() {
    return this.page.getByRole('button', { name: 'Run all frames' }).click({ timeout: 45_000 })
  }

  /** The boards in the database, last changed first. */
  stored() {
    return this.page.evaluate(() => new Promise<StoredBoard[]>((resolve, reject) => {
      const opening = indexedDB.open('yudimath')
      opening.onerror = () => reject(opening.error)
      opening.onsuccess = () => {
        const reading = opening.result.transaction('boards').objectStore('boards').getAll()
        reading.onerror = () => reject(reading.error)
        reading.onsuccess = () => {
          opening.result.close()
          resolve((reading.result as StoredBoard[]).sort((a, b) => b.updatedAt - a.updatedAt))
        }
      }
    }))
  }

  /** The first frame of the board that was saved last. */
  async frame() {
    return (await this.stored())[0]?.board.frames[0]
  }

  async saved() {
    await expect(this.page.getByText('Saved in this browser')).toBeVisible()
  }

  /** The smallest rectangle around all pixels of the 2D board that are nearly pure red, green or blue. */
  drawnIn(channel: 'red' | 'green' | 'blue') {
    return this.page.locator('canvas').first().evaluate((canvas: HTMLCanvasElement, index) => {
      const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
      let [left, top, right, bottom, count] = [Infinity, Infinity, -Infinity, -Infinity, 0]
      for (let i = 0; i < data.length; i += 4) {
        if (![0, 1, 2].every(one => (one === index ? data[i + one] > 220 : data[i + one] < 40))) continue
        const [x, y] = [(i / 4) % canvas.width, Math.floor(i / 4 / canvas.width)]
        ;[left, top, right, bottom, count] = [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(bottom, y), count + 1]
      }
      return { count, left, top, width: count && right - left, height: count && bottom - top }
    }, ['red', 'green', 'blue'].indexOf(channel))
  }
}

/** Counts how often the app draws, from now on. */
export const countPictures = (page: Page) => page.evaluate(() => {
  const counts = { pictures: 0, requests: 0 }
  Object.assign(globalThis, { counts })
  const { stroke } = CanvasRenderingContext2D.prototype
  CanvasRenderingContext2D.prototype.stroke = function (this: CanvasRenderingContext2D, ...path: unknown[]) {
    counts.pictures++
    return stroke.apply(this, path as [Path2D])
  }
  const request = window.requestAnimationFrame
  window.requestAnimationFrame = callback => {
    counts.requests++
    return request.call(window, callback)
  }
})
export const countsOf = (page: Page) => page.evaluate(() => (globalThis as unknown as { counts: { pictures: number; requests: number } }).counts)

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
    await page.goto(`${baseURL}/favicon.svg`)
    await page.evaluate(() => new Promise<void>((resolve, reject) => {
      const deleting = indexedDB.deleteDatabase('yudimath')
      deleting.onsuccess = () => resolve()
      deleting.onerror = deleting.onblocked = () => reject(new Error('The old boards are still there'))
    }))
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
