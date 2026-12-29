import type { Page } from '@playwright/test'
import { expectNoProblems } from './access'
import { expect, test } from './fixtures'
import { Trial, WITH_RING, type Hand } from './trial'

const mouse = ({ mouse }: Page): Hand => {
  let button: 'left' | 'right' = 'left'
  const press = async ([x, y]: readonly [number, number], which: 'left' | 'right') => {
    button = which
    await mouse.move(x, y)
    await mouse.down({ button })
  }
  return { hold: at => press(at, 'right'), take: at => press(at, 'left'), move: ([x, y]) => mouse.move(x, y), letGo: () => mouse.up({ button }), tap: ([x, y]) => mouse.click(x, y) }
}

const pen = async (page: Page): Promise<Hand> => {
  const client = await page.context().newCDPSession(page)
  let [last, button]: [readonly [number, number], 'left' | 'right'] = [[0, 0], 'left']
  const send = async (type: 'mousePressed' | 'mouseMoved' | 'mouseReleased', at = last) => {
    last = at
    await client.send('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button, buttons: type === 'mouseReleased' ? 0 : button === 'right' ? 2 : 1, clickCount: 1, pointerType: 'pen' })
  }
  const press = async (at: readonly [number, number], which: 'left' | 'right') => {
    button = which
    await send('mousePressed', at)
  }
  return { hold: at => press(at, 'right'), take: at => press(at, 'left'), move: at => send('mouseMoved', at), letGo: () => send('mouseReleased'), tap: async at => { await press(at, 'left'); await send('mouseReleased') } }
}

/** What somebody presses in a field where one can only type. `>` stands for the space bar, which goes on to the next place. */
const KEYS = ['x^2+1', '', 'sqrta^2+b^2>>/2', 'int0>1>x^2>/x+1', '']

test('every task can be done with the mouse alone', async ({ page, board: _ }) => {
  const trial = new Trial(page, mouse(page))
  await trial.open()
  for (const [index, work] of WITH_RING.entries()) {
    await trial.start(index + 1, 'Ring and dragging')
    await work(trial, 0)
    await expect(trial.done, `task ${index + 1}`).toHaveText(/ s, 0 wrong$/)
  }
  const results = await page.evaluate(() => JSON.parse(localStorage.getItem('contour-formula-trial')!) as { inputs: string[] }[])
  expect(results.map(({ inputs }) => inputs)).toEqual(Array(5).fill(['mouse']))
  // And they are still there after a reload
  await page.reload()
  await expect(page.getByRole('button', { name: /^Task 5, Ring and dragging: \d.* s, 0 wrong$/ })).toBeVisible()
})

test('a pen opens the ring with its button and drags', async ({ page, board: _ }) => {
  const trial = new Trial(page, await pen(page))
  await trial.open()
  for (const index of [0, 1]) {
    await trial.start(index + 1, 'Ring and dragging')
    await WITH_RING[index](trial, 20)
    await expect(trial.done, `task ${index + 1}`).toBeVisible()
  }
  expect(await page.evaluate(() => localStorage.getItem('contour-formula-trial'))).toContain('"pen"')
})

test('every task can be done with the keyboard alone', async ({ page, board: _ }) => {
  const trial = new Trial(page, mouse(page))
  await trial.open()
  const begin = async (task: number, way: string) => {
    await page.getByRole('button', { name: `Task ${task}, ${way}:` }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByLabel('Formula', { exact: true })).toBeFocused()
  }
  const type = (keys: string) => page.keyboard.type(keys.replaceAll('>', ' '))
  for (const index of [0, 2, 3]) {
    await begin(index + 1, 'Only typing')
    await type(KEYS[index])
    await expect(trial.done, `task ${index + 1}`).toHaveText(/ s, 0 wrong$/)
  }
  // a + bx = y is typed again
  await begin(2, 'Only typing')
  await page.keyboard.press('Control+a')
  await type('y=bx+a')
  await expect(trial.done).toBeVisible()

  // The matrix has no word to type, so it comes from the ring, which opens with a key too
  await begin(5, 'Both together')
  await page.keyboard.press('\\')
  await page.keyboard.press('5')
  await expect(page.getByRole('menuitem', { name: 'Integral with limits' })).toBeFocused()
  await page.keyboard.press('4')
  await expect(page.getByRole('menu')).toBeHidden()
  await type('costheta')
  await page.keyboard.press('Tab')
  await type('-sintheta')
  await page.keyboard.press('Tab')
  await type('sintheta')
  await page.keyboard.press('Tab')
  await type('costheta')
  await expect(trial.done).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('contour-formula-trial'))).not.toContain('"mouse"')

  // Without a drag: what is selected goes aside, and back at the cursor
  await begin(2, 'Ring and dragging')
  await page.keyboard.press('Shift+ArrowLeft')
  await page.keyboard.press('Control+x')
  await expect(page.getByRole('button', { name: 'Loose piece y. Put it at the cursor' })).toBeVisible()
})

test('the ring stays complete at the border, and a wrong step can be taken back', async ({ page, board: _ }) => {
  const trial = new Trial(page, mouse(page))
  await trial.open()
  await trial.start(1, 'Both together')
  const box = (await trial.desk.boundingBox())!
  await page.setViewportSize({ width: 1280, height: 700 })
  await page.mouse.click(box.x + 3, box.y + 30, { button: 'right' })
  const menu = page.getByRole('menuitem')
  await expect(menu).toHaveCount(8)
  for (const item of await menu.all()) {
    const { x, y, width, height } = (await item.boundingBox())!
    for (const [low, high] of [[x, x + width - 1280], [y, y + height - 700]]) {
      expect(low).toBeGreaterThanOrEqual(0)
      expect(high).toBeLessThanOrEqual(0)
    }
  }
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)

  await page.keyboard.type('xy')
  await page.keyboard.press('Backspace')
  await page.keyboard.type('^2+1')
  await expect(trial.done).toHaveText(/ s, 1 wrong$/)
})

test('a drop beside the formula leaves the piece there, and Escape puts it back', async ({ page, board: _ }) => {
  const trial = new Trial(page, mouse(page))
  await trial.open()
  await trial.start(2, 'Both together')
  const signs = page.locator('[data-sign=sign]')
  await expect(signs).toHaveCount(6)
  const [x, y] = await trial.at('sign', 0)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 60, y + 120)
  await page.mouse.move(x + 61, y + 170)
  await expect(page.getByText('Here it stays beside the formula')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(signs).toHaveCount(6)
  await expect(page.locator('[data-loose]')).toHaveCount(0)
})

test('keys change nothing while a piece is in the hand', async ({ page, board: _ }) => {
  const trial = new Trial(page, mouse(page))
  await trial.open()
  await trial.start(1, 'Both together')
  await page.keyboard.type('1/2')
  const signs = page.locator('[data-sign=sign]')
  await expect(signs).toHaveCount(3)
  const [x, y] = await trial.at('sign', 0)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 60, y + 120)
  await page.mouse.move(x + 61, y + 170)
  await expect(page.getByTestId('carried')).toBeVisible()
  for (const key of ['Control+z', 'Control+z', 'Control+z', 'Backspace', 'x', '\\']) await page.keyboard.press(key)
  await page.mouse.up()
  await expect(page.locator('[data-loose]')).toHaveCount(1)
  await expect(page.locator('[data-sign=empty]')).toHaveCount(1)
})

test('typing ends a long press', async ({ page, board: _ }) => {
  const trial = new Trial(page, mouse(page))
  await trial.open()
  await trial.start(1, 'Both together')
  await page.keyboard.type('x+1')
  const signs = page.locator('[data-sign=sign]')
  await expect(signs).toHaveCount(3)
  const [x, y] = await trial.at('sign', 0)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.keyboard.type('2')
  await page.waitForTimeout(600)
  await page.mouse.up()
  await expect(signs).toHaveCount(4)
  await expect(page.getByRole('menu')).toHaveCount(0)
})

test('without a connection the page says so', async ({ page, board: _ }) => {
  await page.route(/typeset/, route => route.abort())
  await page.goto('/trial')
  await expect(page.getByRole('alert').first()).toHaveText(/could not be loaded\. Check your connection\.$/)
})

test('MathLive has the same tasks, with its own fonts', async ({ page, board: _ }) => {
  const trial = new Trial(page, mouse(page))
  await trial.open()
  const failed: string[] = []
  page.on('requestfailed', request => failed.push(request.url()))
  await page.getByRole('button', { name: 'Task 1, MathLive:' }).click()
  await expect(page.getByTestId('mathlive')).toHaveAttribute('data-ready')
  await page.keyboard.type('x^2+1')
  await expect(trial.done).toBeVisible()
  // A corrected exponent is one wrong step, as in our own field
  await page.getByRole('button', { name: 'Task 1, MathLive:' }).click()
  await expect(page.getByTestId('mathlive')).toHaveAttribute('data-ready')
  // It tells about a change a little later, so the keys come as slowly as from a quick person
  await page.keyboard.type('x^3', { delay: 50 })
  // It has left the exponent by itself, so the first press only goes back into it
  for (const key of ['Backspace', 'Backspace', '2', 'ArrowRight', '+', '1']) await page.keyboard.press(key, { delay: 50 })
  await expect(trial.done).toHaveText(/ s, 1 wrong$/)
  // What was written stays to look at
  expect(await page.locator('math-field').evaluate(field => (field as HTMLInputElement).value)).toBe('x^2+1')
  expect(failed).toEqual([])
})

test('axe finds nothing in the page and the ring, in both themes', async ({ page, board: _ }) => {
  const trial = new Trial(page, mouse(page))
  await trial.open()
  for (const theme of ['Light theme', 'Dark theme']) {
    const button = page.getByRole('button', { name: theme })
    if (await button.isVisible()) await button.click()
    await page.getByRole('button', { name: 'Open the ring' }).click()
    await expect(page.getByRole('menuitem')).toHaveCount(8)
    await expectNoProblems(page, `The ring, ${theme}`)
    await page.keyboard.press('Escape')
    await expectNoProblems(page, `The page, ${theme}`)
  }
})
