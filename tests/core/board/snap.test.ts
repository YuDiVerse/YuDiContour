import { describe, expect, it } from 'vitest'
import { groundOf, pixelsPerUnit } from '../../../src/core/board/ground'
import { snapped, stepped, type SnapOrder } from '../../../src/core/board/snap'
import type { Coordinates } from '../../../src/core/board/schema'
import type { Affine } from '../../../src/core/math/affine'
import type { Vec2 } from '../../../src/core/math/vec'

/** 50 pixels for one unit, and the origin at [400, 300]. */
const plain: Affine<Vec2> = { origin: [400, 300], basis: [[50, 0], [0, -50]] }
const order = (parts: Partial<SnapOrder> = {}, toScreen = plain, coordinates?: Coordinates): SnapOrder =>
  ({ ground: groundOf(coordinates, toScreen)!, gridStep: 1, angleUnit: 'pi', others: [], ...parts })
const expectNear = (found: readonly number[] | null, wanted: readonly number[]) => wanted.forEach((value, axis) => expect(found![axis]).toBeCloseTo(value, 9))

describe('snapping', () => {
  it('stops at steps that one can see, and writes them without noise', () => {
    // Half a unit is 25 pixels
    expect(snapped([400 + 2.1 * 50, 300 - 0.9 * 50], order())).toEqual([2, 1])
    expect(snapped([400 + 2.3 * 50, 300 + 1.6 * 50], order())).toEqual([2.5, -1.5])
    // With 1000 pixels for a unit a step is 0.02, and 3 * 0.02 is no whole sum of twos
    expect(snapped([400 + 61, 300], order({}, { origin: [400, 300], basis: [[1000, 0], [0, -1000]] }))).toEqual([0.06, 0])
    // The steps of a frame that counts in threes are 0.6 here
    expect(snapped([400 + 2.1 * 50, 300], order({ gridStep: 3 }))).toEqual([2.4, 0])
  })

  it('has the digits of a pixel when nothing pulls', () => {
    expect(snapped([400 + 104, 300 - 47], order({ isFree: true, others: [[2, 1]] }))).toEqual([2.08, 0.94])
  })

  it('takes the numbers of another point that is near', () => {
    expect(snapped([400 + 1.3 * 50 + 6, 300 - 0.7 * 50], order({ others: [[1.3, 0.7], [1.29, 5]] }))).toEqual([1.3, 0.7])
    expect(snapped([400 + 1.3 * 50 + 12, 300 - 0.7 * 50], order({ others: [[1.3, 0.7]] }))).toEqual([1.5, 0.5])
  })

  it('finds a round angle where no grid point is nearer', () => {
    // 60° with the length 2 is [1, 1.732]
    expect(snapped([401 + 50, 300 - 86.6], order({ from: [0, 0], hasAngles: true }))).toEqual([1, 1.732])
    // On a skewed frame it would not be the angle that one sees
    expect(snapped([401 + 50, 300 - 86.6], order({ from: [0, 0] }))).toEqual([1, 1.5])
    expect(snapped([400 + 51, 300 - 49], order({ from: [0, 0], hasAngles: true }))).toEqual([1, 1])
  })

  it('works on skewed base vectors', () => {
    const skewed: Affine<Vec2> = { origin: [400, 300], basis: [[50, 0], [25, -50]] }
    // [1, 2] is at 1·[50, 0] + 2·[25, −50]
    expect(snapped([400 + 102, 300 - 98], order({}, skewed))).toEqual([1, 2])
  })
})

describe('other coordinates', () => {
  it('has round radii and round angles in a polar frame', () => {
    // [2, π/4] is at [√2, √2]
    const at = [400 + 50 * Math.SQRT2 + 3, 300 - 50 * Math.SQRT2 + 2] as Vec2
    expectNear(snapped(at, order({}, plain, { type: 'polar' })), [2, Math.PI / 4])
    expectNear(snapped(at, order({ angleUnit: 'degrees' }, plain, { type: 'polar' })), [2, Math.PI / 4])
  })

  it('has round numbers on a logarithmic axis, as large as the place', () => {
    const log: Coordinates = { type: 'logarithmic', x: false, y: true, base: 10 }
    // 100 is 2 units high, and 1000 is 3
    expect(snapped([400 + 51, 300 - 102], order({}, plain, log))).toEqual([1, 100])
    expect(snapped([400, 300 - 150], order({}, plain, log))![1]).toBe(1000)
    expect(snapped([400, 300 + 52], order({}, plain, log))![1]).toBeCloseTo(0.1, 9)
  })

  it('knows how large a unit is at a place', () => {
    const ground = groundOf({ type: 'polar' }, plain)!
    // One radian at the radius 3 is 3 units long
    expect(pixelsPerUnit(ground, [3, 1], 0)).toBeCloseTo(50, 4)
    expect(pixelsPerUnit(ground, [3, 1], 1)).toBeCloseTo(150, 4)
  })

  it('has no way back for a flat frame, and for a mapping that only Python knows', () => {
    expect(groundOf(undefined, { origin: [0, 0], basis: [[1, 1], [2, 2]] })).toBeNull()
    expect(groundOf({ type: 'own', x: 'u', y: 'v', u: [0, 1], v: [0, 1] }, plain)).toBeNull()
  })
})

describe('steps of the keys', () => {
  const plain = { ground: { angles: [], logs: [null, null] }, gridStep: 0.5 }

  it('go to the next line of the grid, also from between two lines', () => {
    expect(stepped(1, 0, 1, plain)).toBe(1.5)
    expect(stepped(1, 0, -1, plain)).toBe(0.5)
    expect(stepped(1.2, 0, 1, plain)).toBe(1.5)
    expect(stepped(1.2, 0, -1, plain)).toBe(1)
    expect(stepped(0.1 + 0.2, 0, 1, { ...plain, gridStep: 0.1 })).toBe(0.4)
  })

  it('are 15° for an angle, and the next round number on a logarithmic axis', () => {
    expect(stepped(0, 1, 1, { ground: { angles: [1], logs: [null, null] }, gridStep: 1 })).toBeCloseTo(Math.PI / 12, 11)
    const logs = { ground: { angles: [], logs: [10, null] }, gridStep: 1 }
    expect([stepped(9, 0, 1, logs), stepped(10, 0, 1, logs), stepped(10, 0, -1, logs), stepped(1, 0, -1, logs)]).toEqual([10, 20, 9, 0.9])
  })
})
