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

interface Drawn { block: Block; size?: number; colour?: string; isTurned?: boolean }

/** One picture with these formulas. Says which of them were copied. */
function picture(stamps: Stamps, ...all: Drawn[]) {
  stamps.begin()
  return copied(stamps, all)
}
function moving(stamps: Stamps, ...all: Drawn[]) {
  stamps.begin(false)
  return copied(stamps, all)
}
function copied(stamps: Stamps, all: readonly Drawn[]) {
  return all.map(({ block, size = 16, colour = '#000000', isTurned }) => stamps.draw(ctx, block, size, colour, 0.5, isTurned))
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

it('stretches the nearest copy while the size changes all the time, and draws it sharp when all is still', () => {
  const [stamps, block] = [new Stamps(), blockOf()]
  for (let round = 0; round < 3; round++) picture(stamps, { block, size: 16 })
  expect(block.draw).toHaveBeenCalledTimes(1)
  for (const size of [17, 18, 19, 20]) {
    expect(moving(stamps, { block, size })).toEqual([true])
    // The base line stays where it is, and everything is so much larger
    const [, , , width, , x, , wide] = target.drawImage.mock.lastCall as number[]
    expect(wide).toBeCloseTo((width / 2) * (size / 16), 9)
    expect(x / wide).toBeCloseTo(-9 / width, 9)
  }
  expect(block.draw).toHaveBeenCalledTimes(1)
  // Far from 16 it gets a new place, which is good for all sizes up to there
  for (let size = 30; size < 40; size++) expect(moving(stamps, { block, size })).toEqual([true])
  expect(block.draw).toHaveBeenCalledTimes(2)
  expect(picture(stamps, { block, size: 40 })).toEqual([false])
})

it('begins to copy a formula in a zoom that starts before it was ever still', () => {
  const [stamps, block] = [new Stamps(), blockOf()]
  expect([10, 11, 12, 13].map(size => moving(stamps, { block, size })[0])).toEqual([false, true, true, true])
})

it('paints a formula only once for each step of a colour that changes all the time, and exactly when all is still', () => {
  const partsOf = (colour: string) => [1, 3, 5].map(at => parseInt(colour.slice(at, at + 2), 16))
  const [stamps, block] = [new Stamps(), blockOf()]
  for (let round = 0; round < 3; round++) picture(stamps, { block, colour: '#404040' })
  // Red, green and blue change at different speeds, and still they are painted together
  const colours = Array.from({ length: 64 }, (_, step) => `#${[0x41 + step, 0x40 + (step >> 1), 0x40 - (step >> 2)].map(part => part.toString(16)).join('')}`)
  for (const colour of colours) {
    expect(moving(stamps, { block, colour })).toEqual([true])
    const nearest = vi.mocked(block.draw).mock.calls.map(([, , painted]) => Math.max(...partsOf(painted).map((part, at) => Math.abs(part - partsOf(colour)[at]))))
    expect(Math.min(...nearest)).toBeLessThanOrEqual(9)
  }
  expect(vi.mocked(block.draw).mock.calls.length).toBeLessThanOrEqual(1 + 8)
  // The way back has all of them already
  const before = vi.mocked(block.draw).mock.calls.length
  for (const colour of colours.reverse()) expect(moving(stamps, { block, colour })).toEqual([true])
  expect(vi.mocked(block.draw).mock.calls.length).toBe(before)
  // At rest the colour is exact
  expect(picture(stamps, { block, colour: '#4b4540' })).toEqual([false])
  // Nothing on the sheet is near, so there is no copy in the wrong colour
  expect(moving(stamps, { block, colour: '#00ff00' })).toEqual([false])
  expect(moving(stamps, { block, colour: '#02ff00' })).toEqual([true])
})

it('copies a turned formula only while something moves, because the copy is not quite sharp', () => {
  const [stamps, block] = [new Stamps(), blockOf()]
  for (let round = 0; round < 3; round++) picture(stamps, { block })
  expect(picture(stamps, { block, isTurned: true })).toEqual([false])
  expect(moving(stamps, { block, isTurned: true })).toEqual([true])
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
