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

// One test each, because every press of the finger rests for a moment
for (const [index, work] of WITH_RING.entries()) {
  test(`task ${index + 1} can be done with a finger`, async ({ page, board: _ }) => {
    const trial = new Trial(page, await finger(page))
    await trial.open()
    await trial.start(index + 1, 'Ring and dragging')
    await work(trial, 54)
    await expect(trial.done).toHaveText(/ s, 0 wrong$/)
    const results = await page.evaluate(() => JSON.parse(localStorage.getItem('contour-formula-trial')!) as { inputs: string[] }[])
    expect(results.map(({ inputs }) => inputs)).toEqual([['touch']])
  })
}
