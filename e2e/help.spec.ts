import type { Page } from '@playwright/test'
import { expectNoProblems } from './access'
import { boardFile, expect, SLOW, test, type Board } from './fixtures'

/** The help of the editor, with the real Python. */

const list = (page: Page) => page.getByRole('listbox')
const names = (page: Page) => list(page).getByRole('option')
const callHelp = (page: Page) => page.locator('.cm-help-call')

/** Opens the code of a board from a file, and waits until Python answers questions. */
async function openCode(board: Board, page: Page, code = '', { isRun = true, ...more }: Parameters<typeof boardFile>[0][number] & { isRun?: boolean } = {}) {
  await page.goto('/boards')
  await board.openFile(boardFile([{ code, ...more }]))
  if (isRun) await board.runAll()
  else await board.ready()
  await board.tab('Code')
  await board.editor.click()
  await page.keyboard.press('Control+End')
  await helps(board, page)
}

/** The first answer needs the second Python and Jedi. A mistake in the text gets its mark when they are there. */
async function helps(board: Board, page: Page) {
  const before = await board.editor.evaluate(element => (element as HTMLElement).innerText.replace(/\n$/, ''))
  await page.keyboard.type('\nnobody_knows')
  await expect(board.editor.locator('.cm-lintRange-hint')).toHaveText('nobody_knows', SLOW)
  await page.keyboard.press('Escape')
  for (let index = 0; index < '\nnobody_knows'.length; index++) await page.keyboard.press('Backspace')
  await expect.poll(() => board.editor.evaluate(element => (element as HTMLElement).innerText.replace(/\n$/, ''))).toBe(before)
}

test('completes modules, members after a run, own functions and sliders', async ({ board, page }) => {
  const { keyboard } = page
  const code = 'def triangle(width):\n    """Half of a rectangle."""\n    return width / 2\na = np.array([[1, 2], [3, 4], [5, 6]]) @ np.eye(2)\ndraw([1, triangle(speed)])\n'
  await openCode(board, page, code, { parameters: [{ name: 'speed', value: 1, min: 0, max: 5, step: 0.1 }] })

  await keyboard.type('np.linalg.')
  await expect(names(page).filter({ hasText: /^eig$/ })).toBeVisible()
  await keyboard.type('de')
  await expect(names(page).first()).toHaveText('det')
  await expect(page.locator('.cm-completionInfo')).toContainText('Compute the determinant of an array')
  await page.waitForTimeout(150) // CodeMirror does not take Enter in the first moment
  await keyboard.press('Enter')
  await expect(board.editor).toContainText('np.linalg.det')

  await keyboard.type('\na.resh')
  await expect(names(page).first()).toHaveText('reshape')
  await keyboard.press('Escape')
  await keyboard.type('\ntrian')
  await expect(names(page).first()).toHaveText('triangle')
  await expect(page.locator('.cm-completionInfo')).toContainText('Half of a rectangle')
  await keyboard.press('Escape')
  await keyboard.type('\nspee')
  await expect(names(page).first()).toHaveText('speedslider')
  await keyboard.press('Escape')
  // Nothing appears twice
  await keyboard.type('\nplot_im')
  await expect(names(page).first()).toContainText('plot_implicit')
  const labels = await list(page).locator('.cm-completionLabel').allTextContents()
  expect(new Set(labels).size).toBe(labels.length)
})

test('shows the arguments while one types, once', async ({ board, page }) => {
  const { keyboard } = page
  await openCode(board, page, 'def area(width, height=2):\n    """Says how large it is.\n\n    height: From the ground.\n    """\n    return width * height\n')
  await keyboard.type('np.linspace(0, ')
  await expect(callHelp(page).locator('.cm-help-active')).toHaveText('stop')
  await keyboard.type('1, num')
  await keyboard.press('Escape')
  await keyboard.type('=')
  await expect(page.locator('.cm-help-active')).toHaveCount(0) // Escape closed it for this call
  await keyboard.press('End')
  await keyboard.type('\narea(1, ')
  await expect(callHelp(page).locator('.cm-help-active')).toHaveText('height=2')
  await expect(callHelp(page)).toContainText('height: From the ground.')
  await keyboard.press('End')
  await keyboard.type("\nplot('x', -5")
  await expect(callHelp(page).locator('.cm-help-active')).toHaveText('x_min')
  const foot = page.locator('.code-foot')
  await expect(foot).toContainText('plot: ')
  await expect(foot).not.toContainText('x_min')
  // The inner call comes first
  await keyboard.press('Control+A')
  await keyboard.type('draw(np.array([1, 2]')
  await expect(callHelp(page)).toContainText('np.array(')
  await expect(callHelp(page).locator('.cm-help-active')).toContainText('object')
})

test('does not cover Run with the help for the first line', async ({ board, page }) => {
  await openCode(board, page)
  await page.keyboard.type('np.linspace(0, ')
  await expect(callHelp(page)).toBeVisible()
  const run = page.getByRole('tabpanel').getByRole('button', { name: 'Run', exact: true })
  await run.click({ trial: true })
  await page.keyboard.type('n')
  await expect(names(page).first()).toBeVisible()
  // The list is nearer to the line than the arguments
  expect((await list(page).boundingBox())!.y).toBeLessThan((await callHelp(page).boundingBox())!.y)
  await run.click({ trial: true })
})

test('says what a name means, with the mouse and with a key', async ({ board, page }) => {
  await openCode(board, page, 'matrix = np.ones((3, 2)) * 2\nnp.linalg.det(np.eye(2))\nmatrix')
  await board.editor.getByText('matrix').first().hover({ position: { x: 5, y: 5 } })
  await expect(page.locator('.cm-tooltip-hover')).toContainText('array, 3 × 2')
  await page.mouse.move(5, 5)
  await expect(page.locator('.cm-tooltip-hover')).toBeHidden()
  await page.keyboard.press('Control+I')
  await expect(page.locator('.cm-tooltip-hover')).toContainText('array, 3 × 2')
  await expect(page.locator('.cm-announced')).toContainText('matrix. array, 3 × 2')
  await page.keyboard.press('Escape')
  await expect(page.locator('.cm-tooltip-hover')).toBeHidden()
  // At once, while Python still looks for names
  await page.keyboard.type(' @ matrix.reshape')
  await page.keyboard.press('Control+I')
  await expect(page.locator('.cm-tooltip-hover')).toContainText('reshape')
})

test('knows the large packages before a run, and loads only what it says about them', async ({ board, page }) => {
  const files: string[] = [], packages: string[] = []
  page.on('request', request => {
    const url = request.url()
    if (/assets\/(pandas|scipy|sympy|sklearn)/.test(url)) files.push(url)
    if (/python\/.*(pandas|scipy|sympy|scikit)/.test(url)) packages.push(url)
  })
  const { keyboard } = page
  await openCode(board, page, '', { isRun: false })
  await keyboard.type('np.sin')
  await expect(names(page).first()).toHaveText('sin')
  await keyboard.press('Escape')
  expect(files).toEqual([])
  await keyboard.type('(1)\nimport pandas as pd\npd.read_cs')
  await expect(names(page).first()).toHaveText('read_csv', SLOW)
  await expect(page.locator('.cm-completionInfo')).toContainText('Read a comma-separated values')
  await keyboard.press('Escape')
  await keyboard.type("\ntable = pd.DataFrame({'age': [1, 2]})")
  await keyboard.press('End')
  await keyboard.type("\ntable.groupby('age').mea")
  await expect(names(page).first()).toHaveText('mean')
  await keyboard.press('Escape')
  await keyboard.press('Enter')
  await keyboard.type("table.groupby('age', level")
  await expect(callHelp(page)).toContainText('by=None')
  await expect(callHelp(page).locator('.cm-help-active')).toContainText('level=None')
  expect(files).toHaveLength(1)
  expect(packages).toEqual([])
})

test('marks what Python cannot read, before a run', async ({ board, page }) => {
  await openCode(board, page, 'draw([1, 2])\n')
  await page.keyboard.type('x = 3 +* 2')
  await expect(board.editor.locator('.cm-lintRange-error')).toBeVisible()
  await board.editor.locator('.cm-lintRange-error').hover()
  await expect(page.locator('.cm-tooltip-lint')).toContainText('SyntaxError: invalid syntax')
  for (let index = 0; index < 4; index++) await page.keyboard.press('Backspace')
  await page.keyboard.type('1')
  await expect(board.editor.locator('.cm-lintRange-error')).toBeHidden()

  // The last run knows the old name, and the next one will not
  await board.run('speed = 3\ndraw([speed, 1])')
  await board.done()
  await expect(board.editor.locator('.cm-lintRange-hint')).toHaveCount(0)
  await board.editor.fill('velocity = 3\ndraw([speed, 1])')
  await expect(board.editor.locator('.cm-lintRange-hint')).toHaveText('speed')
})

test('loads the help with the editor only, and has contrast in both themes', async ({ board, page }) => {
  const loaded: string[] = []
  page.on('request', request => { if (/jedi|parso|\/help-/.test(request.url())) loaded.push(request.url()) })
  await page.goto('/boards')
  await board.openFile(boardFile([{ code: 'a = np.ones((3, 2))\ndraw([1, 2])\n' }]))
  await board.runAll()
  await expect(page.getByTestId('announcer')).toContainText('done')
  expect(loaded).toEqual([])
  await board.tab('Code')
  await board.editor.click()
  await page.keyboard.press('Control+End')
  await helps(board, page)
  expect(loaded.length).toBeGreaterThan(0)

  await page.keyboard.type('nobody\n')
  await expect(board.editor.locator('.cm-lintRange-hint')).toBeVisible()
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    await page.keyboard.type('np.linspace(0, ')
    await expect(callHelp(page)).toBeVisible()
    await expectNoProblems(page, `the arguments, ${colorScheme}`)
    await page.keyboard.type('a.')
    // Without a click, but nothing may cover it or cut it off
    await page.locator('.cm-completionInfo').click({ trial: true })
    // The arrow keys of the editor scroll it, and the focus stays in the text
    await expectNoProblems(page, `the list, ${colorScheme}`, ['scrollable-region-focusable'])
    await page.keyboard.press('Escape')
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Control+I')
    await expect(page.locator('.cm-tooltip-hover')).toBeVisible()
    await expectNoProblems(page, `what a name means, ${colorScheme}`)
    await page.keyboard.press('Shift+Home')
    await page.keyboard.press('Delete')
  }
})

test('reads the code of a stranger and runs nothing of it', async ({ board, page }) => {
  await page.addInitScript(() => {
    // Whatever the workers draw or say goes through a port of this page
    const seen: string[] = []
    Object.assign(globalThis, { seen, attacked: false })
    const { set } = Object.getOwnPropertyDescriptor(MessagePort.prototype, 'onmessage')!
    Object.defineProperty(MessagePort.prototype, 'onmessage', {
      set(this: MessagePort, listener: (event: MessageEvent) => void) {
        set!.call(this, (event: MessageEvent) => {
          if (typeof event.data?.type === 'string') seen.push(event.data.type)
          listener(event)
        })
      },
    })
  })
  const html = '<img src=x onerror="attacked=true">'
  const code = `import builtins
class Trap:
    """${html}"""
    def __getattr__(self, name): draw([1, 1])
    @property
    def inside(self): draw([1, 1])
def trap(${'long'.repeat(50)}, b='${html}'):
    """${html}

    b: ${html}
    """
    draw([1, 1])
t = Trap()
draw([1, 1], color='#ff0000')
`
  await openCode(board, page, code, { isRun: false })
  const { keyboard } = page
  await keyboard.type('t.ins')
  await expect(names(page).first()).toHaveText('inside')
  await keyboard.press('Escape')
  await keyboard.type('\ntrap')
  await expect(names(page).first()).toHaveText('trap')
  await expect(page.locator('.cm-completionInfo')).toContainText(html)
  await keyboard.press('Escape')
  await keyboard.type('(1, ')
  await expect(callHelp(page).locator('.cm-help-active')).toContainText('<img')
  await expect(callHelp(page)).toContainText(`b: ${html}`)
  // The name, and not the empty middle of its line
  await board.editor.getByText('class Trap:').hover({ position: { x: 70, y: 10 } })
  await expect(page.locator('.cm-tooltip-hover')).toContainText(html)
  // Nothing ran, and nothing became a part of the page
  const { seen, attacked } = await page.evaluate(() => {
    const { seen, attacked } = globalThis as unknown as { seen: string[]; attacked: boolean }
    return { seen, attacked }
  })
  expect(seen).toContain('helped')
  expect(seen.filter(type => ['running', 'result'].includes(type))).toEqual([])
  expect(attacked).toBe(false)
  await expect(page.locator('.cm-editor img')).toHaveCount(0)
  await expect(page.getByText('This code comes from somebody else')).toBeVisible()
})
