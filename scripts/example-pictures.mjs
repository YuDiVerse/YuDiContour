// Makes the pictures of the examples for the start page: public/examples/<name>-<light|dark>.webp.
// Start `npm run dev` first, then run `node scripts/example-pictures.mjs [name...]`. Look at them before you commit them.
import { chromium } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const ADDRESS = process.env.APP ?? 'http://localhost:3000'
const SIZE = { width: 720, height: 450 }
const AT_ONCE = 4

const source = readFileSync(new URL('../src/examples/examples.ts', import.meta.url), 'utf8')
const all = [...source.matchAll(/^ {4}name: '([a-z]+)'/gm)].map(([, name]) => name)
const names = process.argv.length > 2 ? process.argv.slice(2) : all

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })

async function take(context, theme, name) {
  const page = await context.newPage()
  await page.goto(`${ADDRESS}/examples/${name}`)
  await page.getByText(/: done, \d/).waitFor({ state: 'attached', timeout: 60_000 })
  await page.keyboard.press('m')
  // Only the frame, on the whole window
  await page.addStyleTag({ content: '.board-page > :not(main), main > :not(canvas):not(.absolute.inset-0) { display: none !important } .board-page { display: block !important } .board-area { height: 100% } main > .absolute:not(.inset-0) { display: none !important }' })
  await page.waitForTimeout(2500)
  const png = (await page.screenshot()).toString('base64')
  const webp = await page.evaluate(async ({ png, width, height }) => {
    const image = new Image()
    image.src = `data:image/png;base64,${png}`
    await image.decode()
    const canvas = Object.assign(document.createElement('canvas'), { width, height })
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, 0, 0, width, height)
    return canvas.toDataURL('image/webp', 0.82).split(',')[1]
  }, { png, ...SIZE })
  const file = fileURLToPath(new URL(`../public/examples/${name}-${theme}.webp`, import.meta.url))
  writeFileSync(file, Buffer.from(webp, 'base64'))
  console.log(`${name}-${theme}.webp  ${(webp.length * 0.75 / 1024).toFixed(0)} KB`)
  await page.close()
}

for (const theme of ['dark', 'light']) {
  const context = await browser.newContext({ viewport: SIZE, deviceScaleFactor: 2, colorScheme: theme })
  const waiting = [...names]
  // The first one brings Python into the cache
  await take(context, theme, waiting.shift())
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (waiting.length > 0) await take(context, theme, waiting.shift())
  }))
  await context.close()
}
await browser.close()
