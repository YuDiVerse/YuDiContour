import type { Locator } from '@playwright/test'
import { test, expect } from './fixtures'

/**
 * Counts the pure red, green and blue pixels of the canvas, which are the colours of the 3D axes.
 * The pixels are only there in the same animation frame in which the app drew them. This callback
 * is requested after the one of the app, so it runs right after the app has drawn. A screenshot
 * would also work, but it can take more than 20 seconds with software WebGL.
 */
function axisPixels(canvas: Locator) {
  return canvas.evaluate((element: HTMLCanvasElement) => new Promise<number[]>(resolve => {
    requestAnimationFrame(() => {
      const gl = element.getContext('webgl2')!
      const { drawingBufferWidth: width, drawingBufferHeight: height } = gl
      const data = new Uint8Array(width * height * 4)
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data)
      const count = [0, 0, 0]
      for (let i = 0; i < data.length; i += 4) {
        const colour = [data[i], data[i + 1], data[i + 2]]
        const strong = colour.findIndex(value => value > 120)
        if (strong >= 0 && colour.every((value, index) => index === strong || value < 60)) count[strong]++
      }
      resolve(count)
    })
  }))
}

test('switches a frame to 3D and shows its axes', async ({ board, page }) => {
  await board.open()
  await board.drawFrame()
  await page.getByRole('button', { name: '3D', exact: true }).click()
  await page.getByRole('button', { name: 'Switch Mode' }).click()

  await expect(page.locator('canvas')).toHaveCount(2)
  await expect(page.locator('canvas').nth(1)).toBeVisible()
  await expect.poll(async () => (await board.frame())?.frameType).toBe('3d-viewport')
  await expect.poll(async () => Math.min(...await axisPixels(page.locator('canvas').nth(1))), { timeout: 15_000 }).toBeGreaterThan(50)

  // The 3D view follows its frame when the size of the board changes
  const before = (await page.locator('canvas').nth(1).boundingBox())!
  await page.setViewportSize({ width: 1180, height: 800 })
  await expect.poll(async () => (await page.locator('canvas').nth(1).boundingBox())!.x).toBeCloseTo(before.x - 50, 0)
})
