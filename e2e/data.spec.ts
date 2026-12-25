import { expectNoProblems } from './access'
import { boardFile, expect, SLOW, test, type Board } from './fixtures'

/** Data from files, from a spreadsheet and the ones that everybody has. */

const openData = async (board: Board) => {
  await board.tools.getByRole('button', { name: 'Data' }).click()
  await expect(board.page.getByRole('heading', { name: 'Data', exact: true })).toBeVisible()
}
const choose = (board: Board, text: string | Buffer, name = 'trees.csv') =>
  board.page.getByLabel('Data file').setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(text) })
const add = (board: Board) => board.page.getByRole('button', { name: 'Add to the board' })
const paste = (board: Board, text: string) => board.page.getByLabel('Paste cells here').evaluate((field, value) => {
  const clipboardData = new DataTransfer()
  clipboardData.setData('text/plain', value)
  field.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
}, text)

const EVIL = '<img src=x onerror="document.title=\'stolen\'">'
const TREES = `kind;height in m;age\n"${EVIL.replaceAll('"', '""')}";1,5;10\noak;2,5;20\noak;3,25;30\n`

test('a file becomes a picture, and stays with the board', async ({ board, page }) => {
  await board.open()
  await openData(board)
  await expectNoProblems(page, 'the window for data')
  await choose(board, TREES)
  await expect(page.getByLabel('Between the cells')).toHaveValue(';')
  await expect(page.getByLabel('Decimal sign')).toHaveValue('comma')
  await expect(page.getByRole('cell', { name: '3.25' })).toBeVisible()
  // The cell is only a text, here and in the legend
  await expect(page.getByRole('cell', { name: EVIL })).toBeVisible()
  await expect(page.locator('dialog img')).toHaveCount(0)
  await expectNoProblems(page, 'the preview of data')
  await add(board).click()
  await expect(page.getByTestId('announcer')).toContainText('trees: done', SLOW)
  await expect(page).not.toHaveTitle('stolen')
  await board.tab('Code')
  await expect(board.editor).toContainText("scatter(data['height in m'], data['age'], group=data['kind'])")
  await expect(page.getByText('Saved in this browser')).toBeVisible()

  await page.reload()
  await board.ready()
  await board.tab('Objects')
  await expect(page.getByText('3 points', { exact: true })).toBeVisible(SLOW)
  await openData(board)
  await expect(page.getByText('3 rows, 3 columns')).toBeVisible()
  await page.getByRole('button', { name: 'Remove trees' }).click()
  await expect(page.getByText('3 rows, 3 columns')).toBeHidden()
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await board.tab('Code')
  await expect(board.error).toContainText('trees')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(board.error).toBeHidden(SLOW)
})

test('a bad file says where it is wrong, and nothing is added', async ({ board, page }) => {
  await board.open()
  await openData(board)
  await choose(board, 'a,b\n1,2\n\n3,4,5\n')
  await expect(page.getByRole('alert')).toContainText('Row 4, column 3: The row has 3 cells, and the first one has 2.')
  await expect(add(board)).toBeDisabled()
  await page.getByRole('button', { name: 'Back' }).click()

  // A word among numbers is no mistake of the file, but nothing happens in silence
  await choose(board, `height\n${[1, 2, 3, 4, 5, 6].join('\n')}\ntall\n`)
  await expect(page.getByText('height: 1 cell is not a number. Row 8, column 1: “tall” is not a number.')).toBeVisible()
  await page.getByLabel('Kind of height').selectOption('number')
  await expect(page.getByText('1 missing')).toBeVisible()
  await page.getByRole('button', { name: 'Back' }).click()

  await choose(board, Buffer.alloc(10 * 1024 * 1024 + 1, 'a'), 'huge.csv')
  await expect(page.getByRole('alert')).toContainText('This file has 10.0 MB. Up to 10 MB are possible')
})

test('cells from a spreadsheet are pasted, and get a name that is free', async ({ board, page }) => {
  await board.open()
  await openData(board)
  await paste(board, 'day\tsteps\n1\t4000\n2\t5200\n')
  await expect(page.getByLabel('Between the cells')).toHaveValue('\t')
  await page.getByLabel('Name in the code').fill('penguins')
  await expect(page.getByText('The app has data with this name. Choose another one')).toBeVisible()
  await expect(add(board)).toBeDisabled()
  await page.getByLabel('Name in the code').fill('walks')
  await page.getByLabel('Draw it in a new frame').uncheck()
  await add(board).click()
  await expect(page.getByText('dataset("walks")')).toBeVisible()
  await page.getByRole('button', { name: 'Draw it: walks' }).click()
  await expect(page.getByTestId('announcer')).toContainText('walks: done', SLOW)
})

test('data goes into the file of a board and comes back', async ({ board, page }) => {
  await board.open()
  await openData(board)
  await choose(board, TREES)
  await add(board).click()
  await expect(page.getByTestId('announcer')).toContainText('trees: done', SLOW)
  await page.getByRole('button', { name: 'Share', exact: true }).click()
  const saved = page.waitForEvent('download')
  await page.getByRole('button', { name: /board file|as a file/i }).click()
  const path = await (await saved).path()
  await page.evaluate(() => indexedDB.deleteDatabase('yudimath'))
  await page.goto('/boards')
  await page.getByLabel('Board file').setInputFiles(path)
  await expect(page.getByText('It brings data: trees with 3 rows.')).toBeVisible()
  await page.getByRole('button', { name: 'Open as a new board' }).click()
  await board.runAll()
  await expect(page.getByTestId('announcer')).toContainText('trees: done', SLOW)
})

test('a slider that chooses the random numbers has a button for a new sample', async ({ board, page }) => {
  await board.show(boardFile([{ name: 'Sample', code: 'draw_points([[np.random.default_rng(seed).normal(), 0]])', parameters: [{ name: 'seed', value: 1, min: 1, max: 100, step: 1 }] }]))
  const slider = page.getByRole('slider', { name: 'seed' })
  await expect(slider).toHaveValue('1')
  await page.getByRole('button', { name: 'New sample' }).click()
  await expect(slider).not.toHaveValue('1')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(slider).toHaveValue('1')
})
