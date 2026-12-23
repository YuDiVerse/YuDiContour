import type { Locator, Page } from '@playwright/test'
import { test, expect } from './fixtures'

/** Counts the pure red, green and blue pixels on screen, which are the colours of the 3D axes. */
async function axisPixels(page: Page, canvas: Locator) {
  const png = (await canvas.screenshot({ timeout: 20_000 })).toString('base64')
  return page.evaluate(async data => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob())
    const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!
    context.drawImage(image, 0, 0)
    const { data: rgba } = context.getImageData(0, 0, image.width, image.height)
    const count = { red: 0, green: 0, blue: 0 }
    for (let i = 0; i < rgba.length; i += 4) {
      const [r, g, b] = rgba.subarray(i, i + 3)
      if (r > 150 && g < 60 && b < 60) count.red++
      if (g > 120 && r < 60 && b < 60) count.green++
      if (b > 150 && r < 60 && g < 60) count.blue++
    }
    return count
  }, png)
}

test('switches a frame to 3D and shows its axes', async ({ board, page }) => {
  await board.open()
  await board.drawFrame()
  await page.getByRole('button', { name: '3D', exact: true }).click()
  await page.getByRole('button', { name: 'Switch Mode' }).click()

  await expect(page.locator('canvas')).toHaveCount(2)
  await expect.poll(async () => (await board.frame())?.frameType).toBe('3d-viewport')
  await expect(async () => {
    const { red, green, blue } = await axisPixels(page, page.locator('canvas').nth(1))
    expect(Math.min(red, green, blue)).toBeGreaterThan(50)
  }).toPass({ timeout: 30_000 })
})
