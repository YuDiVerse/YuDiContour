import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Stamps } from '../../src/render2d/stamps'
import type { Block } from '../../src/text/blocks'

const blockOf = (width = 2): Block => ({ width, ascent: 1, descent: 0.5, isOutline: true, draw: vi.fn() })
const target = { drawImage: vi.fn() }
const ctx = target as unknown as CanvasRenderingContext2D

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ setTransform: vi.fn() } as unknown as null)
  target.drawImage.mockReset()
})
afterEach(() => { vi.restoreAllMocks() })

/** One picture with these formulas. Says which of them were copied. */
function picture(stamps: Stamps, ...all: { block: Block; size?: number; colour?: string }[]) {
  stamps.begin()
  return all.map(({ block, size = 16, colour = '#000000' }) => stamps.draw(ctx, block, size, colour, 0.5))
}

it('copies a formula that two pictures after each other had', () => {
  const [stamps, block] = [new Stamps(), blockOf()]
  expect([1, 2, 3, 4].map(() => picture(stamps, { block })[0])).toEqual([false, false, true, true])
  expect(block.draw).toHaveBeenCalledTimes(1)
  // On whole pixels of the screen, as large as it is on the sheet
  const [, , , width, height, x, y, wide, high] = target.drawImage.mock.lastCall as number[]
  expect([wide, high]).toEqual([width / 2, height / 2])
  for (const value of [2 * x, 2 * y]) expect(Number.isInteger(value)).toBe(true)
  expect(picture(stamps, { block, colour: '#ff0000' })).toEqual([false])
  stamps.clear()
  expect(picture(stamps, { block })).toEqual([false])
})

it('paints nothing on the sheet while the size changes all the time', () => {
  const [stamps, block] = [new Stamps(), blockOf()]
  for (let size = 10; size < 20; size++) expect(picture(stamps, { block, size })).toEqual([false])
  expect(block.draw).not.toHaveBeenCalled()
})

it('starts a new sheet when the old one is full of what nobody shows', () => {
  const stamps = new Stamps()
  // Three of them fill the sheet
  const [old, next] = [0, 1].map(() => Array.from({ length: 3 }, () => ({ block: blockOf(40), size: 20 })))
  const large = (list: typeof old) => list.map(({ block }) => ({ block: { ...block, ascent: 14 }, size: 20 }))
  const [first, second] = [large(old), large(next)]
  for (let round = 0; round < 2; round++) picture(stamps, ...first)
  expect(picture(stamps, ...first)).toEqual([true, true, true])
  for (let round = 0; round < 2; round++) picture(stamps, ...second)
  expect(picture(stamps, ...second)).toEqual([true, true, true])
})

it('draws what has no room, and does not paint the sheet again and again', () => {
  const stamps = new Stamps()
  const all = Array.from({ length: 6 }, () => ({ block: { ...blockOf(40), ascent: 14 }, size: 20 }))
  for (let round = 0; round < 3; round++) picture(stamps, ...all)
  const copied = picture(stamps, ...all).filter(Boolean).length
  expect(copied).toBeGreaterThan(0)
  expect(copied).toBeLessThan(6)
  const painted = () => all.reduce((sum, { block }) => sum + vi.mocked(block.draw).mock.calls.length, 0)
  const before = painted()
  for (let round = 0; round < 5; round++) picture(stamps, ...all)
  expect(painted()).toBe(before)
})
