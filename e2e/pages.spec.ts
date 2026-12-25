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

test('leads from every page to help, the terms, privacy and the licences', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'How sharing works' }).click()
  await expect(page).toHaveURL(/\/help#share$/)
  await expect(page.getByText('You get a link that everybody can open')).toBeInViewport()
  const more = page.getByRole('navigation', { name: 'More' })
  for (const [name, title] of [['Terms of use', 'Terms of use'], ['Privacy', 'Privacy'], ['Help', 'Help']] as const) {
    await more.getByRole('link', { name }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title)
  }
  await more.getByRole('link', { name: 'Licences' }).click()
  await expect(page.locator('body')).toContainText('three 0.')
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

test('gives the panel the size that the user wants, and keeps it', async ({ board, page }) => {
  await board.open('/examples/tangent')
  await board.tab('Code')
  const panel = page.getByRole('complementary', { name: 'Panel' })
  const width = async () => (await panel.boundingBox())!.width
  const usual = await width()
  const grip = page.getByRole('separator', { name: 'Width of the panel' })
  const { x, y, width: thick, height } = (await grip.boundingBox())!
  const middle: [number, number] = [x + thick / 2, y + height / 2]
  await board.drag(middle, [middle[0] - 200, middle[1]])
  await expect.poll(width).toBeGreaterThan(usual + 195)
  expect(await width()).toBeLessThan(usual + 205)
  // The board has the rest, and nothing lies above the picture
  const [canvas, side] = [(await board.canvas.boundingBox())!, (await panel.boundingBox())!]
  expect(canvas.x + canvas.width).toBeLessThanOrEqual(side.x)

  await grip.focus()
  await page.keyboard.press('ArrowRight')
  await expect.poll(width).toBeLessThan(usual + 160)
  const kept = await width()
  await page.reload()
  await expect.poll(width).toBeCloseTo(kept, 0)

  await page.getByRole('button', { name: 'Large panel' }).click()
  await expect.poll(width).toBeGreaterThan(0.6 * 1280 - 40)
  await page.keyboard.press('Escape')
  await expect.poll(width).toBeCloseTo(kept, 0)
  await grip.dblclick()
  await expect.poll(width).toBeCloseTo(usual, 0)
})
