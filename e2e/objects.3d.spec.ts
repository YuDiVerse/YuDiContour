import { cameraFor } from '../src/core/board/space'
import { boardFile, expect, SLOW, test } from './fixtures'

/** Moving a vector in a 3D frame, and putting a new one into it. */

test('drags a tip along the floor and with Shift upwards, and puts a new vector down with two clicks', async ({ board, page }) => {
  await board.show(boardFile([{ mode: '3d', code: "draw([2, 1, 1], color='#ff0000')  # mine" }]))
  await expect(page.getByTestId('announcer')).toContainText('done', SLOW)
  const camera = cameraFor({ position: [12, 7, 8], target: [0, 0, 0] }, 'z', { width: 400, height: 400 })
  const [left, top] = await board.at(-4, 4)
  const at = (...place: [number, number, number]): [number, number] => {
    const { x, y } = camera.project(place)!
    return [left + x, top + y]
  }
  const code = async () => (await board.frames())[0].code
  await board.drag(at(2, 1, 1), at(-1, 2, 1))
  await expect.poll(code).toBe("draw([-1, 2, 1], color='#ff0000')  # mine")

  await page.mouse.move(...at(-1, 2, 1))
  await page.keyboard.down('Shift')
  await page.mouse.down()
  await page.mouse.move(...at(-1, 2, 2))
  await page.mouse.move(...at(-1, 2, 3))
  await page.mouse.up()
  await page.keyboard.up('Shift')
  await expect.poll(code).toBe("draw([-1, 2, 3], color='#ff0000')  # mine")

  await board.tools.getByRole('button', { name: 'Vector' }).click()
  await page.mouse.click(...at(1, 1, 0))
  await page.mouse.click(...at(3, 2, 0))
  await expect.poll(code).toMatch(/\ndraw\(\[2, 1, 0\], color='#[0-9a-f]{6}', start=\[1, 1, 0\]\)$/)
})
