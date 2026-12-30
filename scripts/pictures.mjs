// Makes the still pictures of the start page: public/pictures/examples/<name>-<theme>.webp of each example,
// public/pictures/lessons/<name>-<theme>.webp of each lesson at the step in COVERS, and
// public/pictures/scenes/<name>-<theme>.webp and -small.webp of each scene at its top.
// Start `npm run dev` first, then run `node scripts/pictures.mjs [name...]`. Look at them before you commit them.
import { chromium } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const ADDRESS = process.env.APP ?? 'http://localhost:3000'
const EXAMPLE = { width: 720, height: 450 }
const SMALL = { width: 320, height: 225 }
/** The width of the stage for a small picture. Points and lines have a size in pixels, so they are larger on a smaller stage. */
const SMALL_STAGE = { words: '230px' }
const AT_ONCE = 4
/** The step of each lesson that shows best what it is about. */
const COVERS = {
  determinant: 2, eigenvectors: 4, basis: 3, squares: 5, derivative: 6, rectangles: 4, taylor: 5, gradient: 5, polar: 3, logarithm: 3, cone: 3, planes: 3, lines: 4, quadrics: 3,
  means: 3, confidence: 3, coin: 3, anscombe: 3, components: 3, clusters: 5, descent: 3, overfitting: 5,
}

const namesIn = (file, pattern) => [...readFileSync(new URL(file, import.meta.url), 'utf8').matchAll(pattern)].map(([, name]) => name)
const wanted = process.argv.slice(2)
const chosen = names => (wanted.length > 0 ? names.filter(name => wanted.includes(name)) : names)
const examples = chosen(namesIn('../src/examples/examples.ts', /^ {4}name: '([a-z]+)'/gm))
const lessons = chosen(namesIn('../src/examples/lessons.ts', /^ {2}\{ name: '([a-z]+)'/gm))
const scenes = chosen(namesIn('../src/features/home/scenes.ts', /^ {2}\{ name: '([a-z]+)'/gm))

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })

function save(folder, name, webp) {
  mkdirSync(new URL(`../public/pictures/${folder}/`, import.meta.url), { recursive: true })
  const data = Buffer.from(webp.split(',')[1], 'base64')
  writeFileSync(fileURLToPath(new URL(`../public/pictures/${folder}/${name}.webp`, import.meta.url)), data)
  console.log(`${folder}/${name}.webp  ${(data.length / 1024).toFixed(0)} KB`)
}

/** The picture that the app itself makes for the list of boards. It has both themes. */
async function takeBoard(context, folder, name) {
  const page = await context.newPage()
  // Only an account can change an example, and it has room for 25 boards. Nobody asks the server, so any name will do
  await page.addInitScript(() => localStorage.setItem('contour-account', 'pictures'))
  await page.goto(`${ADDRESS}/${folder}/${name}`)
  // The text for people who cannot see the board says what each frame has
  await page.waitForFunction(() => [...document.querySelectorAll('p.sr-only')].some(({ textContent }) => /^\d+ frames?\. /.test(textContent) && !/\. Empty/.test(textContent)), null, { timeout: 60_000 })
  for (let step = 1; folder === 'lessons' && step < COVERS[name]; step++) await page.getByRole('button', { name: 'Next', exact: true }).click()
  // A step with an animation draws all of its states first
  await page.waitForTimeout(folder === 'lessons' ? 5000 : 1500)
  // Only a changed board is saved, and on another page its picture is made at once
  await page.getByLabel('Name of the board').fill(name)
  await page.getByText('Saved in this browser').waitFor()
  const id = page.url().split('/').at(-1)
  await page.getByRole('link', { name: 'My boards' }).click()
  await page.locator(`a[href$="${id}"] img`).waitFor({ timeout: 30_000 })
  const pictures = await page.evaluate(async ({ id, size }) => {
    const database = await new Promise(resolve => { indexedDB.open('yudimath').onsuccess = ({ target }) => resolve(target.result) })
    const { light, dark } = await new Promise(resolve => { database.transaction('pictures').objectStore('pictures').get(id).onsuccess = ({ target }) => resolve(target.result) })
    // There are more examples and lessons than an account has room for
    const stores = database.transaction(['boards', 'cloud'], 'readwrite')
    for (const name of ['boards', 'cloud']) stores.objectStore(name).delete(id)
    return Promise.all([light, dark].map(async blob => {
      const canvas = Object.assign(document.createElement('canvas'), size)
      const ctx = canvas.getContext('2d')
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(await createImageBitmap(blob), 0, 0, size.width, size.height)
      return canvas.toDataURL('image/webp', 0.84)
    }))
  }, { id, size: EXAMPLE })
  save(folder, `${name}-light`, pictures[0])
  save(folder, `${name}-dark`, pictures[1])
  await page.close()
}

/** The canvas of the stage itself, because the page shows through it. */
async function takeScenes(theme) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: theme, reducedMotion: 'reduce' })
  const page = await context.newPage()
  await page.goto(ADDRESS)
  const picks = page.getByRole('group', { name: 'Choose what to see' }).getByRole('button')
  const all = namesIn('../src/features/home/scenes.ts', /^ {2}\{ name: '([a-z]+)'/gm)
  // Without movement the 3D view waits for the first choice
  await picks.last().click()
  await page.locator('.stage[data-ready]').waitFor({ timeout: 30_000 })
  for (const name of scenes) {
    await picks.nth(all.indexOf(name)).click()
    await page.waitForTimeout(1200)
    save('scenes', `${name}-${theme}`, await page.locator('.stage canvas').evaluate(canvas => canvas.toDataURL('image/webp', 0.84)))
    await page.evaluate(width => document.querySelector('.stage').style.setProperty('--stage', width), SMALL_STAGE[name] ?? '480px')
    await page.waitForTimeout(600)
    save('scenes', `${name}-${theme}-small`, await page.locator('.stage canvas').evaluate((canvas, size) => {
      const copy = Object.assign(document.createElement('canvas'), size)
      const ctx = copy.getContext('2d')
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(canvas, 0, 0, size.width, size.height)
      return copy.toDataURL('image/webp', 0.84)
    }, SMALL))
    await page.evaluate(() => document.querySelector('.stage').style.removeProperty('--stage'))
  }
  await context.close()
}

async function takeBoards() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const waiting = [...examples.map(name => ['examples', name]), ...lessons.map(name => ['lessons', name])]
  // The first one brings Python into the cache
  if (waiting.length > 0) await takeBoard(context, ...waiting.shift())
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (waiting.length > 0) await takeBoard(context, ...waiting.shift())
  }))
  await context.close()
}

if (scenes.length > 0) await Promise.all([takeScenes('dark'), takeScenes('light')])
await takeBoards()
await browser.close()
