import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { boardFile, expect, test, type Board } from './fixtures'

/** Pictures of the board as files. */

const CODE = "plot('0*x + 1', -3, 3, color='#ff0000')\nshow_formula(r'\\sqrt{x}', [0, -2], color='#00ff00')\nfill_determinant([[1, 0], [0, -1]], color='#0000ff')"

async function save(board: Board, page: Page, format: 'PNG' | 'SVG') {
  await board.show(boardFile([{ code: CODE }]))
  await board.shows('red')
  await page.getByRole('button', { name: 'Share' }).click()
  await page.getByRole('radio', { name: format }).check()
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save picture' }).click()
  const download = await downloading
  await expect(page.getByText(`Saved as ${download.suggestedFilename()}`)).toBeVisible()
  return { name: download.suggestedFilename(), bytes: await readFile(await download.path()) }
}

/** What a viewer shows of the file: its size, and how much of it has one of the three colours. */
const look = (page: Page, bytes: Buffer, type: string) => page.evaluate(async ({ base64, type }) => {
  const image = new Image()
  image.src = `data:${type};base64,${base64}`
  await image.decode()
  const { width, height } = image
  const ctx = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d')!
  ctx.drawImage(image, 0, 0)
  const { data } = ctx.getImageData(0, 0, width, height)
  const counts = [0, 0, 0]
  for (let at = 0; at < data.length; at += 4) {
    for (const one of [0, 1, 2]) if (data[at + one] > 150 && [0, 1, 2].every(other => other === one || data[at + other] < 100)) counts[one]++
  }
  return { width, height, counts }
}, { base64: bytes.toString('base64'), type })

test('saves the board as PNG, with its formulas', async ({ board, page }) => {
  const { name, bytes } = await save(board, page, 'PNG')
  expect(name).toBe('From a file.png')
  const { width, height, counts } = await look(page, bytes, 'image/png')
  // The medium size has two pixels for each one of the page, and the longer side has 1000 there
  expect([width, height]).toEqual([2000, 2000])
  expect(Math.min(...counts)).toBeGreaterThan(200)
})

test('saves the board as SVG, which another program can show', async ({ board, page }) => {
  const { name, bytes } = await save(board, page, 'SVG')
  expect(name).toBe('From a file.svg')
  const text = bytes.toString('utf8')
  // Curves are lines in it, and it needs nothing from anywhere else
  expect(text).toMatch(/<path d="M[^"]+" fill="none" stroke="#ff0000"/)
  expect(text).not.toMatch(/<script|<foreignObject|(href|src)="(?!data:)|url\((?!#|["']?data:)/)
  const { width, height, counts } = await look(page, bytes, 'image/svg+xml')
  expect([width, height]).toEqual([1000, 1000])
  expect(Math.min(...counts)).toBeGreaterThan(50)
})
