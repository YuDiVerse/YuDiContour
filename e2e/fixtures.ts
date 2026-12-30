import { test as base, chromium, expect, type BrowserContext, type Page } from '@playwright/test'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Coordinates } from '../src/core/board/schema'
import type { BoardCanvasElement } from '../src/render2d/view'

interface StoredFrame { id: string; name?: string; mode: string; code: string; parameters: { name: string }[]; bounds: { x: number; y: number; width: number; height: number } }
interface StoredBoard {
  updatedAt: number
  board: { settings: { name: string }; frames: StoredFrame[] }
}

/** A part of a frame in a file. What is left out has its usual value. */
export interface FileFrame { id?: string; name?: string; mode?: '2d' | '3d'; code?: string; x?: number; y?: number; width?: number; height?: number; parameters?: object[]; coordinates?: Coordinates; parentId?: string; basis?: number[][] }

/** A board as the app writes it into a file. */
export const boardFile = (frames: FileFrame[], zoom = 50) => ({
  format: 'yudimath-board', version: 3, id: 'file', settings: { name: 'From a file', gridStep: 1 }, view: { x: 0, y: 0, zoom },
  frames: frames.map(({ id, name, mode = '2d', code = '', x = -4, y = -4, width = 8, height = 8, parameters = [], coordinates, parentId = null, basis = [[1, 0, 0], [0, 1, 0], [0, 0, 1]] }, index) => ({
    id: id ?? `frame${index}`, ...(name && { name }), parentId, mode, origin: [x + width / 2, y + height / 2, 0], basis,
    bounds: { x, y, width, height }, gridStep: 1, view: { x: 0, y: 0, zoom: 1 },
    camera: { position: [12, 7, 8], target: [0, 0, 0] }, code, parameters, ...(coordinates && { coordinates }),
  })),
})

/** Python has to start first, and all other checks can use the processor at the same time. */
export const SLOW = { timeout: 45_000 }

export class Board {
  // Not in the short form, because `npm run bench` uses this class in Node, which only removes types
  readonly page: Page
  constructor(page: Page) { this.page = page }

  get canvas() { return this.page.locator('canvas.board-canvas') }
  get editor() { return this.page.getByTestId('editor').locator('.cm-content') }
  get error() { return this.page.getByTestId('run-error') }
  get printed() { return this.page.getByRole('region', { name: 'Printed text' }) }
  get tools() { return this.page.getByRole('toolbar', { name: 'Add to the board' }) }

  /** Opens a page with a board, and waits for Python. */
  async open(path = '/board/new') {
    await this.page.goto(path)
    await expect(this.canvas).toBeVisible()
    await this.ready()
  }

  async ready() {
    await expect(this.page.getByText('Loading Python')).toBeHidden(SLOW)
  }

  /** Where a point of the board is on the page, while its middle is in the middle. */
  async at(x: number, y: number, zoom = 50): Promise<[number, number]> {
    const box = (await this.canvas.boundingBox())!
    return [box.x + box.width / 2 + zoom * x, box.y + box.height / 2 - zoom * y]
  }

  /** The way from the numbers of the first frame to the page, read from the numbers at its axes. */
  async plane(id?: string): Promise<(x: number, y: number) => [number, number]> {
    const box = (await this.canvas.boundingBox())!
    const frame = id ?? (await this.frames())[0].id
    const numbers = (await this.textsAtRest()).filter(one => one.frame === frame && one.kind === 'number' && one.text !== '0')
      .map(({ text, box: { min, max } }) => ({ value: Number(text.replace('−', '-')), at: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2] }))
    // The numbers of x are at one height
    const heights = numbers.map(one => numbers.filter(other => Math.abs(other.at[1] - one.at[1]) < 1).length)
    const isOfX = numbers.map((_, index) => heights[index] === Math.max(...heights))
    const [across, up] = ([0, 1] as const).map(axis => {
      const mine = numbers.filter((_, index) => isOfX[index] === (axis === 0)).sort((a, b) => a.value - b.value)
      const [first, last] = [mine[0], mine[mine.length - 1]]
      const unit = (last.at[axis] - first.at[axis]) / (last.value - first.value)
      return (value: number) => first.at[axis] + unit * (value - first.value)
    })
    return (x, y) => [box.x + across(x), box.y + up(y)]
  }

  /** One finger, with real touches of the browser. */
  async pull(from: [number, number], to: [number, number]) {
    const client = await this.page.context().newCDPSession(this.page)
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...points: [number, number][]) =>
      client.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y]) => ({ x, y })) })
    await touch('touchStart', from)
    await touch('touchMove', [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2])
    await touch('touchMove', to)
    await touch('touchEnd')
  }

  async drag(from: [number, number], to: [number, number]) {
    const { mouse } = this.page
    await mouse.move(...from)
    await mouse.down()
    await mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2)
    await mouse.move(...to)
    await mouse.up()
  }

  /** Draws a frame from x = -7 to 2 and from y = -3 to 4. One unit is 50 pixels. */
  async drawFrame(mode: '2d' | '3d' = '2d') {
    await this.tools.getByRole('button', { name: 'Frame' }).click()
    if (mode === '3d') await this.page.getByRole('radio', { name: '3D' }).check({ force: true })
    await this.drag(await this.at(-7, 4), await this.at(2, -3))
    await expect(this.page.getByRole('form', { name: 'New frame' })).toBeHidden()
  }

  tab(name: 'Objects' | 'Code' | 'Properties' | 'Assistant') {
    return this.page.getByRole('tab', { name }).click()
  }

  async write(code: string) {
    await this.tab('Code')
    await this.editor.fill(code)
  }

  /** Writes code into the selected frame and runs it. */
  async run(code: string) {
    await this.write(code)
    await this.page.getByRole('tabpanel').getByRole('button', { name: 'Run', exact: true }).click()
  }

  done(options?: { timeout: number }) {
    return expect(this.page.getByRole('tabpanel').getByText(/^Done: \d+ objects?$/)).toBeVisible(options)
  }

  /** Opens a board as a file from the user, on a page that has the field. Its code waits for `runAll`. */
  async openFile(file: object) {
    await this.chooseFile(JSON.stringify(file))
    await this.page.getByRole('button', { name: 'Open as a new board' }).click()
    await expect(this.canvas).toBeVisible()
  }

  chooseFile(text: string, name = 'board.json') {
    return this.page.getByLabel('Board file').setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) })
  }

  async runAll() {
    await this.ready()
    await this.page.getByRole('button', { name: 'Run all frames' }).click()
  }

  /** A board from a file with all of its pictures. */
  async show(file: object) {
    await this.page.goto('/boards')
    await this.openFile(file)
    await this.runAll()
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

  /** Waits for the pictures of the boards for the list. They are drawn when a board was left alone for a while. */
  async pictured() {
    await expect.poll(() => this.page.evaluate(() => new Promise<number>((resolve, reject) => {
      const opening = indexedDB.open('yudimath')
      opening.onerror = () => reject(opening.error)
      opening.onsuccess = () => {
        const counting = opening.result.transaction('pictures').objectStore('pictures').count()
        counting.onsuccess = () => {
          opening.result.close()
          resolve(counting.result)
        }
      }
    }))).toBeGreaterThan(0)
  }

  /** The frames of the board that was saved last. */
  async frames() {
    return (await this.stored())[0]?.board.frames ?? []
  }

  async saved() {
    // Two saves in the account are up to 20 seconds apart, see `src/store/pace.ts`
    await expect(this.page.getByText(/^Saved in (this browser|your account)$/)).toBeVisible({ timeout: 25_000 })
  }

  /** Every text, number, name and legend on the board with its place, or null while something still moves. */
  drawnTexts() {
    return this.canvas.evaluate(canvas => (canvas as BoardCanvasElement).drawnTexts ?? null)
  }

  /** The same as soon as nothing moves and the picture has something. It is one answer: a second question can come while the next picture is made. */
  async textsAtRest(options?: { timeout: number }) {
    let texts = await this.drawnTexts()
    await expect.poll(async () => (texts = await this.drawnTexts())?.length ?? 0, options).toBeGreaterThan(0)
    return texts!
  }

  /** Waits until so many texts of the code are on the board. */
  showsTexts(count: number, options?: { timeout: number }) {
    return expect.poll(async () => (await this.drawnTexts())?.filter(({ kind }) => kind === 'text').length, options).toBe(count)
  }

  /** The names of all pairs of them that lie on each other by more than a pixel. */
  async touchingTexts() {
    const texts = await this.drawnTexts()
    if (!texts) return ['The picture still changes']
    if (texts.length === 0) return ['There is no text at all']
    return texts.flatMap((one, index) => texts.slice(index + 1)
      .filter(({ box }) => ([0, 1] as const).every(axis => Math.min(one.box.max[axis], box.max[axis]) - Math.max(one.box.min[axis], box.min[axis]) > 1))
      .map(other => `${one.kind} "${one.text}" on ${other.kind} "${other.text}"`))
  }

  /** What a screen reader finds of the picture. */
  get spokenTexts() { return this.page.getByRole('list', { name: 'Texts in the picture' }).getByRole('listitem') }

  /** The smallest rectangle around all pixels of the 2D board that are nearly pure red, green or blue. */
  drawnIn(channel: 'red' | 'green' | 'blue') {
    return this.canvas.evaluate((canvas: HTMLCanvasElement, index) => {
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

  /** Waits until the picture has so much of a colour, or none with 0. */
  async shows(channel: 'red' | 'green' | 'blue', least = 50, options?: { timeout: number }) {
    const amount = expect.poll(async () => (await this.drawnIn(channel)).count, options)
    await (least === 0 ? amount.toBe(0) : amount.toBeGreaterThan(least))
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
      const { viewport, baseURL, hasTouch, isMobile } = workerInfo.project.use
      const folder = join(tmpdir(), 'yudimath-e2e', `${workerInfo.project.name}-${workerInfo.parallelIndex}`)
      const context = await chromium.launchPersistentContext(folder, { ...launchOptions, viewport, baseURL, hasTouch, isMobile, reducedMotion: 'reduce' })
      await use(context)
      await context.close()
    },
    { scope: 'worker' },
  ],

  page: async ({ profile, baseURL }, use) => {
    const page = await profile.newPage()
    await page.goto(`${baseURL}/favicon.svg`)
    await page.evaluate(() => {
      localStorage.clear()
      return Promise.all(['yudimath', 'yudimath-keys', 'firebaseLocalStorageDb'].map(name => new Promise<void>((resolve, reject) => {
        const deleting = indexedDB.deleteDatabase(name)
        deleting.onsuccess = () => resolve()
        deleting.onerror = deleting.onblocked = () => reject(new Error(`The old ${name} is still there`))
      })))
    })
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
