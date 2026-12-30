import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { boardFile, expect, test, type Board } from './fixtures'

/** Pictures of the board as files. */

const CODE = "plot('0*x + 1', -3, 3, color='#ff0000')\nshow_formula(r'\\sqrt{x}', [0, -2], color='#00ff00')\nfill_determinant([[1, 0], [0, -1]], color='#0000ff')"

async function show(board: Board, code: string) {
  await board.show(boardFile([{ code }]))
  await board.shows('red')
}

async function save(page: Page, format: 'PNG' | 'SVG') {
  await page.getByRole('button', { name: 'Share' }).click()
  await page.getByRole('radio', { name: format }).check()
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save picture' }).click()
  const download = await downloading
  await expect(page.getByText(`Saved as ${download.suggestedFilename()}`)).toBeVisible()
  return { name: download.suggestedFilename(), bytes: await readFile(await download.path()) }
}

/** What a viewer shows of the file: its size, and how much of it has one of the three colours, and how wide the red is. */
const look = (page: Page, bytes: Buffer, type: string) => page.evaluate(async ({ base64, type }) => {
  const image = new Image()
  image.src = `data:${type};base64,${base64}`
  await image.decode()
  const { width, height } = image
  const ctx = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d')!
  ctx.drawImage(image, 0, 0)
  const { data } = ctx.getImageData(0, 0, width, height)
  const counts = [0, 0, 0]
  let [left, right] = [Infinity, -Infinity]
  for (let at = 0; at < data.length; at += 4) {
    for (const one of [0, 1, 2]) if (data[at + one] > 150 && [0, 1, 2].every(other => other === one || data[at + other] < 100)) counts[one]++
    if (data[at] <= 150 || data[at + 1] >= 100 || data[at + 2] >= 100) continue
    left = Math.min(left, (at / 4) % width)
    right = Math.max(right, (at / 4) % width)
  }
  return { width, height, counts, red: right - left }
}, { base64: bytes.toString('base64'), type })

test('saves the board as PNG, with its formulas', async ({ board, page }) => {
  await show(board, CODE)
  const { name, bytes } = await save(page, 'PNG')
  expect(name).toBe('From a file.png')
  const { width, height, counts } = await look(page, bytes, 'image/png')
  // The medium size has two pixels for each one of the page, and the longer side has 1000 there
  expect([width, height]).toEqual([2000, 2000])
  expect(Math.min(...counts)).toBeGreaterThan(200)
})

test('saves the board as SVG, which another program can show', async ({ board, page }) => {
  await show(board, CODE)
  const { name, bytes } = await save(page, 'SVG')
  expect(name).toBe('From a file.svg')
  const text = bytes.toString('utf8')
  // Curves are lines in it, and it needs nothing from anywhere else
  expect(text).toMatch(/<path d="M[^"]+" fill="none" stroke="#ff0000"/)
  expect(text).not.toMatch(/<script|<foreignObject|(href|src)="(?!data:)|url\((?!#|["']?data:)/)
  const { width, height, counts } = await look(page, bytes, 'image/svg+xml')
  expect([width, height]).toEqual([1000, 1000])
  expect(Math.min(...counts)).toBeGreaterThan(50)
})

test('saves whole curves, also when the page shows only a part of them', async ({ board, page }) => {
  // Python samples a curve for the part that one can see. The one of the loop has another k at the end of the run
  await show(board, "for k in [1, 2]:\n    plot(lambda x: 0*x + k, -3, 3, color='#ff0000' if k == 1 else '#00ff00')")
  const widthNow = async (format: 'PNG' | 'SVG') => {
    const { bytes } = await save(page, format)
    await page.keyboard.press('Escape')
    const { red, width } = await look(page, bytes, format === 'PNG' ? 'image/png' : 'image/svg+xml')
    return red / width
  }
  const usual = await widthNow('PNG')
  expect(usual).toBeGreaterThan(0.5)

  await page.mouse.move(...await board.at(0, 0))
  for (let step = 0; step < 6; step++) await page.mouse.wheel(0, -300)
  await expect.poll(async () => (await board.drawnIn('red')).count === 0 || (await board.drawnIn('red')).width > 700).toBe(true)
  expect(Math.abs(await widthNow('PNG') - usual)).toBeLessThan(0.01)
  expect(Math.abs(await widthNow('SVG') - usual)).toBeLessThan(0.01)
})
