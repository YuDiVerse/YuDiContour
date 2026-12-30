import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { Trial, WITH_RING, type Hand } from './trial'

/** Real touches of the browser. A finger that rests for a moment opens the ring. */
const finger = async (page: Page): Promise<Hand> => {
  const client = await page.context().newCDPSession(page)
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...points: (readonly [number, number])[]) =>
    client.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y]) => ({ x, y })) })
  return {
    hold: async at => {
      await send('touchStart', at)
      await expect(page.getByRole('menu')).toBeVisible()
    },
    take: at => send('touchStart', at).then(() => {}),
    move: to => send('touchMove', to).then(() => {}),
    letGo: () => send('touchEnd').then(() => {}),
    tap: async at => {
      await send('touchStart', at)
      await send('touchEnd')
    },
  }
}

test('a word that the keyboard holds back is shown letter by letter', async ({ page, board: _ }) => {
  const trial = new Trial(page, await finger(page))
  await trial.open()
  await trial.start(3, 'Only typing')
  const field = page.getByLabel('Formula', { exact: true })
  await expect(field).toBeFocused()
  const signs = page.locator('[data-sign=sign]')
  const client = await page.context().newCDPSession(page)
  const compose = (text: string) => client.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length })
  await compose('s')
  await expect(signs).toHaveCount(1)
  await compose('sq')
  await expect(signs).toHaveCount(2)
  await compose('sqrt')
  await compose('sqrta')
  // The root and the a, before the word has ended
  await expect(signs).toHaveCount(2)
  await client.send('Input.insertText', { text: 'sqrta' })
  await expect(signs).toHaveCount(2)
  await page.keyboard.type('^2+')
  await compose('b')
  await client.send('Input.insertText', { text: 'b' })
  await page.keyboard.type('^2  /')
  await compose('2')
  // Done without the end of the last word
  await expect(trial.done).toHaveText(/ s, 0 wrong$/)
})

test('a finger that goes sideways changes the order, and one that goes up makes a fraction', async ({ page, board: _ }) => {
  const hand = await finger(page)
  const trial = new Trial(page, hand)
  await trial.open()
  await page.keyboard.type('ab')
  const formula = trial.desk.locator('.sr-only math')
  await expect(formula).toHaveText('ab')
  const [[x, y], [z]] = [await trial.at('sign', 0), await trial.at('sign', 1)]
  await hand.take([z, y])
  await hand.move([z - 15, y])
  await hand.move([x - 10, y])
  await expect(formula).toHaveText('ba')
  await hand.move([x, y - 45])
  await expect(formula.locator('mfrac > *')).toHaveText(['b', 'a'])
  await hand.letGo()
  await expect(page.getByTestId('carried')).toHaveCount(0)
})

// One test each, because every press of the finger rests for a moment
for (const [index, work] of WITH_RING.entries()) {
  test(`task ${index + 1} can be done with a finger`, async ({ page, board: _ }) => {
    const trial = new Trial(page, await finger(page))
    await trial.open()
    await trial.start(index + 1, 'Ring and dragging')
    await work(trial)
    await expect(trial.done).toHaveText(/ s, 0 wrong$/)
    const results = await page.evaluate(() => JSON.parse(localStorage.getItem('contour-formula-trial')!) as { inputs: string[] }[])
    expect(results.map(({ inputs }) => inputs)).toEqual([['touch']])
  })
}
