// Makes the still pictures of the start page: public/examples/<name>-<theme>.webp of each example, and
// public/scenes/<name>-<theme>.webp and -small.webp of each scene at its top.
// Start `npm run dev` first, then run `node scripts/pictures.mjs [name...]`. Look at them before you commit them.
import { chromium } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const ADDRESS = process.env.APP ?? 'http://localhost:3000'
const EXAMPLE = { width: 720, height: 450 }
const SMALL = { width: 320, height: 225 }
const AT_ONCE = 4

const namesIn = (file, pattern) => [...readFileSync(new URL(file, import.meta.url), 'utf8').matchAll(pattern)].map(([, name]) => name)
const wanted = process.argv.slice(2)
const chosen = names => (wanted.length > 0 ? names.filter(name => wanted.includes(name)) : names)
const examples = chosen(namesIn('../src/examples/examples.ts', /^ {4}name: '([a-z]+)'/gm))
const scenes = chosen(namesIn('../src/features/home/scenes.ts', /^ {2}\{ name: '([a-z]+)'/gm))

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })

function save(folder, name, webp) {
  mkdirSync(new URL(`../public/${folder}/`, import.meta.url), { recursive: true })
  const data = Buffer.from(webp.split(',')[1], 'base64')
  writeFileSync(fileURLToPath(new URL(`../public/${folder}/${name}.webp`, import.meta.url)), data)
  console.log(`${folder}/${name}.webp  ${(data.length / 1024).toFixed(0)} KB`)
}

async function takeExample(context, theme, name) {
  const page = await context.newPage()
  await page.goto(`${ADDRESS}/examples/${name}`)
  await page.getByText(/: done, \d/).waitFor({ state: 'attached', timeout: 60_000 })
  // Only the frame, on the whole window
  await page.addStyleTag({ content: '.board-page { display: block !important } .board-page > :not(main), .board-area > :not(:first-child), .frame-buttons { display: none !important } .board-area { height: 100% }' })
  if (await page.getByRole('button', { name: 'Show the board' }).count() === 0) await page.keyboard.press('m')
  await page.waitForTimeout(2500)
  const png = (await page.screenshot()).toString('base64')
  save('examples', `${name}-${theme}`, await page.evaluate(async ({ png, width, height }) => {
    const image = new Image()
    image.src = `data:image/png;base64,${png}`
    await image.decode()
    const canvas = Object.assign(document.createElement('canvas'), { width, height })
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, 0, 0, width, height)
    return canvas.toDataURL('image/webp', 0.84)
  }, { png, ...EXAMPLE }))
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
    // Points and lines have a size in pixels, so a small picture is one of a small stage
    await page.evaluate(() => document.querySelector('.stage').style.setProperty('--stage', '480px'))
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

async function takeExamples(theme) {
  const context = await browser.newContext({ viewport: EXAMPLE, deviceScaleFactor: 2, colorScheme: theme })
  const waiting = [...examples]
  // The first one brings Python into the cache
  if (waiting.length > 0) await takeExample(context, theme, waiting.shift())
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (waiting.length > 0) await takeExample(context, theme, waiting.shift())
  }))
  await context.close()
}

if (scenes.length > 0) await Promise.all([takeScenes('dark'), takeScenes('light')])
for (const theme of ['dark', 'light']) await takeExamples(theme)
await browser.close()
