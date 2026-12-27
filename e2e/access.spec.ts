import { expectNoProblems } from './access'
import { boardFile, expect, SLOW, test } from './fixtures'

/** The pages for people who use a keyboard or a screen reader. */

for (const colorScheme of ['light', 'dark'] as const) {
  test(`axe finds no problem on the pages in the ${colorScheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme })
    for (const path of ['/', '/boards', '/lessons', '/examples', '/docs', '/help', '/terms', '/privacy', '/nothing']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expectNoProblems(page, path)
    }
  })

  test(`axe finds no problem in the list of boards and the search in the ${colorScheme} theme`, async ({ board, page }) => {
    await page.emulateMedia({ colorScheme })
    await board.show(boardFile([{ code: 'draw([2, 1])' }]))
    await board.saved()
    await page.getByRole('link', { name: 'My boards' }).click()
    await expect(page.getByRole('link', { name: /From a file/ }).locator('img')).toBeVisible()
    await expectNoProblems(page, 'the list')
    await page.getByRole('button', { name: 'Search' }).click()
    await expect(page.getByRole('dialog', { name: 'Search' })).toBeVisible()
    await expectNoProblems(page, 'the search')
  })

  test(`axe finds no problem on an empty board and in the forms in the ${colorScheme} theme`, async ({ board, page }) => {
    await page.emulateMedia({ colorScheme })
    await board.open()
    await expectNoProblems(page, 'an empty board')
    for (const tool of ['Frame', 'Vector', 'Function', 'Curve', 'Surface', 'Matrix', 'Text', 'Slider']) {
      await board.tools.getByRole('button', { name: tool }).click()
      await expect(page.getByRole('form')).toBeVisible()
      await expectNoProblems(page, `the form ${tool}`)
      await page.keyboard.press('Escape')
    }
  })

  test(`axe finds no problem on a board with code in the ${colorScheme} theme`, async ({ board, page }) => {
    await page.emulateMedia({ colorScheme })
    await board.show(boardFile([{ code: "draw([2, 1])\nplot('sin(x)', -3, 3)", parameters: [{ name: 'a', value: 1, min: 0, max: 2, step: 0.1 }] }]))
    await expectNoProblems(page, 'a board from a file')
    await page.keyboard.press('n')
    for (const tab of ['Objects', 'Code', 'Properties', 'Assistant'] as const) {
      await board.tab(tab)
      if (tab === 'Code') await expect(board.editor).toBeVisible()
      await expectNoProblems(page, tab)
    }
    await board.run('draw([1, 1])\nprint(a)\nnothing')
    await expect(board.error).toBeVisible()
    await expectNoProblems(page, 'a mistake')
    for (const name of ['Settings', 'Keyboard and mouse', 'Share']) {
      await page.getByRole('button', { name, exact: true }).click()
      await expect(page.getByRole('dialog')).toBeVisible()
      await expectNoProblems(page, name)
      await page.keyboard.press('Escape')
    }
  })
}

test('makes a function and a vector with the keyboard only', async ({ board, page }) => {
  const { keyboard } = page
  await page.goto('/')
  // From the top of the page to the button for a new board
  const newBoard = page.getByRole('link', { name: 'New board' })
  for (let press = 0; press < 12 && !await newBoard.evaluate(element => element === document.activeElement); press++) await keyboard.press('Tab')
  await expect(newBoard).toBeFocused()
  await keyboard.press('Enter')
  await expect(board.canvas).toBeVisible()

  // The third tool of the dock. The first field has the focus, and Python may still load
  await keyboard.press('3')
  await expect(page.getByRole('form').getByRole('textbox').first()).toBeFocused()
  await keyboard.press('Control+A')
  await keyboard.type('0*x + 2')
  await expect(page.getByTestId('written-line')).toContainText("plot('0*x + 2'")
  await keyboard.press('Enter')
  await expect(page.getByRole('form')).toBeHidden()
  const said = page.getByTestId('announcer')
  await expect(said).toContainText('done, 1 object', SLOW)

  await keyboard.press('2')
  await expect(page.getByRole('form').getByRole('textbox').first()).toBeFocused()
  await keyboard.press('Control+A')
  await keyboard.type('3')
  await keyboard.press('Tab')
  await keyboard.press('Control+A')
  await keyboard.type('-1')
  await keyboard.press('Enter')
  await expect(said).toContainText('done, 2 objects')

  // One frame has both, and the list says so
  const list = page.getByRole('list', { name: /^Objects of/ })
  await expect(list).toHaveCount(1)
  await expect(list).toContainText('Vector (3, −1)')
  await expect.poll(async () => (await board.frames()).map(({ code }) => code)).toEqual([expect.stringMatching(/^plot\('0\*x \+ 2'.*\ndraw\(\[3, -1\]/)])

  await keyboard.press('Control+Z')
  await expect(said).toContainText('done, 1 object')
  // The list of keys opens and closes, and the focus is where it was
  await keyboard.press('?')
  await expect(page.getByRole('dialog', { name: 'Keyboard and mouse' })).toBeVisible()
  await keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
})

test('writes code with the keyboard, with help for the drawing functions', async ({ board, page }) => {
  const { keyboard } = page
  await board.open()
  await board.drawFrame()
  await board.tab('Code')
  await board.editor.focus()
  await keyboard.type('plot_par')
  await expect(page.getByRole('listbox')).toContainText('plot_parametric')
  await expect(page.getByRole('option', { selected: true })).toBeVisible()
  await page.waitForTimeout(150) // CodeMirror does not take Enter in the first moment, so that nobody accepts by mistake
  await keyboard.press('Enter')
  await expect(board.editor).toContainText('plot_parametric(')
  await expect(page.getByRole('tabpanel')).toContainText('plot_parametric(')

  await keyboard.press('Control+A')
  await keyboard.type("draw([1, 2], color='#ff0000')")
  await keyboard.press('Control+Enter')
  await board.shows('red')

  // Escape and Tab leave the editor
  await keyboard.press('Escape')
  await keyboard.press('Tab')
  await expect(board.editor).not.toBeFocused()
})
