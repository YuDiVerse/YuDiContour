import { test, expect } from './fixtures'

test('switches a frame to 3D and mounts a WebGL canvas', async ({ board, page }) => {
  await board.open()
  await board.drawFrame()
  await page.getByRole('button', { name: '3D', exact: true }).click()
  await page.getByRole('button', { name: 'Switch Mode' }).click()

  await expect(page.locator('canvas')).toHaveCount(2)
  await expect.poll(async () => (await board.frame())?.frameType).toBe('3d-viewport')
})
