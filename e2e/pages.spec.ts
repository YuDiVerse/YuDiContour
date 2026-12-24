import { boardFile, expect, SLOW, test } from './fixtures'

/** The pages around the board. The scene of the start page has a test in `space.3d.spec.ts`. */

test('opens the board of the start page with the slider where the visitor left it', async ({ page }) => {
  await page.goto('/')
  const pick = page.getByRole('button', { name: 'A circle around a circle' })
  await pick.click()
  await expect(pick).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('A circle around a circle')
  await page.getByRole('slider', { name: 'Thickness' }).fill('0.9')
  await page.getByRole('link', { name: 'Open this board' }).click()
  await expect(page).toHaveURL(/\/examples\/torus$/)
  await expect(page.getByRole('slider', { name: 'thickness' })).toHaveValue('0.9')
})

test('finds examples and functions, with the keyboard only', async ({ page }) => {
  const { keyboard } = page
  await page.goto('/docs')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await keyboard.press('/')
  await expect(page.getByRole('searchbox')).toBeFocused()
  await keyboard.type('plot surface')
  await expect(page.getByRole('dialog').getByRole('link').first()).toHaveAccessibleName(/^plot_surface/)
  await keyboard.press('Enter')
  await expect(page).toHaveURL(/\/docs#plot_surface$/)
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.getByRole('heading', { name: /^plot_surface/ })).toBeInViewport()

  await keyboard.press('/')
  await keyboard.type('nothing like that')
  await expect(page.getByRole('dialog').getByRole('status')).toContainText('Nothing has')
  await keyboard.press('Control+A')
  await keyboard.type('slope')
  await expect(page.getByRole('dialog').getByRole('link', { name: /^The slope of a curve/ })).toBeVisible()
  await keyboard.press('Control+A')
  await keyboard.type('tangent touches')
  await keyboard.press('ArrowDown')
  await keyboard.press('Enter')
  await expect(page).toHaveURL(/\/examples\/tangent$/)
})

test('starts a new board with the form that was chosen in the list', async ({ board, page }) => {
  await page.goto('/boards')
  await page.getByRole('link', { name: 'A function' }).click()
  await expect(page.getByRole('form').getByRole('textbox').first()).toHaveValue('sin(x)')
  // Nothing of it is on the board before the user adds it, and the view is where it was
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: 'What do you want to see?' })).toBeVisible()
  expect(await board.stored()).toEqual([])
})

test('keeps the change of a slider that plays for long', async ({ board, page }) => {
  await board.show(boardFile([{ code: "draw([a, 1], color='#ff0000')", parameters: [{ name: 'a', value: 1, min: 1, max: 3, step: 0.01 }] }]))
  await board.saved()
  const before = (await board.stored())[0].updatedAt
  // Without a pause there is no quiet moment for saving. After five seconds it happens anyway
  await page.getByRole('button', { name: /^Play a/ }).click()
  await expect.poll(async () => (await board.stored())[0].updatedAt, { timeout: 9000 }).toBeGreaterThan(before)
  await page.getByRole('button', { name: /^(Stop|Pause) a/ }).click()
  // All of it is one step of undo
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('slider', { name: 'a', exact: true })).toHaveValue('1')
})

test('changes the picture of an open form with a slider of the frame', async ({ board, page }) => {
  await board.show(boardFile([{ code: "draw([0, a], color='#ff0000')", parameters: [{ name: 'a', value: 1, min: 0, max: 3, step: 0.1 }] }]))
  await board.shows('red')
  await page.mouse.click(...await board.at(-3, 3))
  await board.tools.getByRole('button', { name: 'Function' }).click()
  await page.getByRole('form').getByRole('textbox').first().fill('0x + a')
  await expect(page.getByTestId('written-line')).toContainText("plot('0*x + a'")
  await page.getByRole('slider', { name: 'a', exact: true }).fill('2')
  await expect.poll(async () => (await board.drawnIn('red')).height, SLOW).toBeGreaterThan(80)
})
