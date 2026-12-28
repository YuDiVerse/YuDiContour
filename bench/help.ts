import { expect, type Browser, type Page } from '@playwright/test'
import { Board, boardFile } from '../e2e/fixtures.ts'
import { WINDOW } from './draw.ts'

/** Measures the help of the editor in the real app: from the key to the list of names. */

const CODE = `import random
import pandas as pd
import sympy as sp
def triangle(width, height):
    inside = width * height
    return inside / 2
a = np.array([[1, 2], [3, 4]]) @ np.eye(2)
table = pd.DataFrame({'age': [1, 2]})
text = 'word'
draw([1, t1])
`

/** The last sign is the key that is measured. */
const KEYS = ['np.', 'np.linalg.', 'np.random.', 'a.', 'a.T.', 'text.', 'random.', 't', 'w', 'x = i', 'triangle(1, 2).', 'a.r', 'pd.', 'sp.', 'table.', "table.groupby('age')."]

/** Median, in milliseconds. */
export const HELP_TARGET = 100
const ROUNDS = 5

/** Waits until Python answers questions. Then an unknown name gets a mark. */
export async function openHelp(board: Board, page: Page) {
  await board.tab('Code')
  await board.editor.click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type('nobody_knows')
  await expect(board.editor.locator('.cm-lintRange-hint')).toBeVisible({ timeout: 60_000 })
  await page.keyboard.press('Escape')
  await page.keyboard.press('Shift+Home')
  await page.keyboard.press('Delete')
}

/** Notes when a key goes down, and when the first picture with a list of names comes after it. Runs in the page. */
function watchList() {
  const watch = globalThis as unknown as { pressed: number; shown: number }
  addEventListener('keydown', () => { watch.pressed = performance.now(); watch.shown = 0 }, true)
  new MutationObserver(() => {
    if (watch.shown === 0 && document.querySelector('.cm-tooltip-autocomplete li')) {
      watch.shown = -1
      requestAnimationFrame(() => { watch.shown = performance.now() })
    }
  }).observe(document.body, { childList: true, subtree: true })
}

export async function measureHelp(browser: Browser, url: string): Promise<{ first: number; median: number; slow: number; worst: string }> {
  const page = await browser.newPage({ baseURL: url, viewport: WINDOW })
  try {
    const board = new Board(page)
    await board.show(boardFile([{ code: CODE, parameters: [{ name: 't1', value: 1, min: -10, max: 10, step: 0.1 }] }]))
    // Unpacking and importing pandas and SymPy takes 10 to 18 seconds. It is not what is measured
    await expect(page.getByTestId('announcer')).toContainText('done', { timeout: 60_000 })
    await openHelp(board, page)
    await page.evaluate(watchList)
    const times: { text: string; time: number }[] = []
    for (let round = 0; round < ROUNDS; round++) {
      for (const text of KEYS) {
        await page.keyboard.type(text.slice(0, -1))
        await page.keyboard.press('Escape')
        await expect(page.getByRole('listbox')).toBeHidden()
        await page.keyboard.type(text.slice(-1))
        const time = await page.waitForFunction(() => {
          const { pressed, shown } = globalThis as unknown as { pressed: number; shown: number }
          return shown > 0 ? shown - pressed : null
        }, null, { timeout: 10_000 })
        times.push({ text, time: (await time.jsonValue())! })
        await page.keyboard.press('Escape')
        await page.keyboard.press('Shift+Home')
        await page.keyboard.press('Delete')
      }
    }
    if (process.env.BENCH_DETAILS) for (const text of KEYS) console.log(text.padEnd(20), times.filter(one => one.text === text).map(({ time }) => time.toFixed(0)).join(' '))
    const sorted = [...times].sort((a, b) => a.time - b.time)
    return { first: times[0].time, median: sorted[sorted.length >> 1].time, slow: sorted[Math.floor(sorted.length * 0.95)].time, worst: sorted.at(-1)!.text }
  } finally {
    await page.close()
  }
}

/** Asks for names again and again, without a change of the code, until `isOver`. */
export async function keepAsking(page: Page, isOver: () => boolean): Promise<number> {
  const lists = page.getByRole('listbox')
  let count = 0
  while (!isOver()) {
    await page.keyboard.press('Control+Space')
    if (await lists.waitFor({ timeout: 3000 }).then(() => true, () => false)) count++
    await page.keyboard.press('Escape')
  }
  return count
}
