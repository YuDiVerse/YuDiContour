import { describe, expect, it } from 'vitest'
import { meshSurface, type SurfaceOptions } from '../../../src/core/math/surface'
import { distance, type Vec3 } from '../../../src/core/math/vec'
import reference from '../../fixtures/math-reference.json'
import { meshFacts, unit } from './helpers'

const mesh = async (f: (x: number, y: number) => number, options: Partial<SurfaceOptions> = {}) =>
  meshFacts(await meshSurface((x, y) => x.map((value, index) => f(value, y[index])), { x: [-2, 2], y: [-2, 2], columns: 40, rows: 40, ...options }))

describe('surfaces z = f(x, y)', () => {
  it('gives a plane its exact area and normal, with two triangles for each cell', async () => {
    const facts = await mesh((x, y) => 2 * x - y + 3)
    expect(facts.triangles).toBe(2 * 40 * 40)
    expect(facts.points).toHaveLength(41 * 41)
    expect(facts.area).toBeCloseTo(16 * Math.sqrt(6), 9)
    for (const normal of facts.normals) expect(distance(normal, unit([-2, 1, 1] as Vec3))).toBeLessThan(1e-6)
    expect(facts.againstNormal).toBe(0)
    expect(facts.isOriented).toBe(true)
  })

  it('comes nearer to the area from SciPy, four times for half the step', async () => {
    const waves = (x: number, y: number) => Math.sin(x) * Math.cos(y)
    const error = async (n: number) => reference.areas.waves - (await mesh(waves, { x: [0, 3], y: [0, 2], columns: n, rows: n })).area
    const [coarse, fine] = await Promise.all([error(20), error(40)])
    expect(Math.abs(fine / reference.areas.waves)).toBeLessThan(0.001)
    expect(coarse / fine).toBeGreaterThan(3.7)
    expect(coarse / fine).toBeLessThan(4.3)
  })

  it('has the normals of the function', async () => {
    const facts = await mesh((x, y) => Math.sin(x) * Math.cos(y))
    facts.points.forEach(([x, y], index) => {
      const expected = unit([-Math.cos(x) * Math.cos(y), Math.sin(x) * Math.sin(y), 1] as Vec3)
      expect(distance(facts.normals[index], expected)).toBeLessThan(1e-6)
    })
  })

  it.each([1, 1e-9, 1e9])('cuts a jump where it is, without a wall, at the height %d (M8)', async size => {
    const edge = 0.137
    const facts = await mesh((x, y) => size * ((x > edge ? 1 : 0) + 0.1 * y))
    const isLow = facts.points.map(([x]) => x <= edge)
    // Two flat parts that cover everything. A wall would add the height of the jump
    expect(facts.area).toBeCloseTo(16 * Math.hypot(1, 0.1 * size), size > 1 ? -2 : 6)
    expect(facts.points.filter(([x], index) => isLow[index] && Math.abs(x - edge) < 1e-9).length).toBeGreaterThan(40)
    facts.points.forEach(([, y, z], index) => expect(z / size - 0.1 * y).toBeCloseTo(isLow[index] ? 0 : 1, 6))
    // The normals next to the jump do not see it
    for (const normal of facts.normals) expect(distance(normal, unit([0, -0.1 * size, 1] as Vec3))).toBeLessThan(1e-5)
  })

  it('cuts jumps along a slanted line and along steps', async () => {
    const slanted = await mesh((x, y) => (x + 0.6 * y > 0.05 ? 1 : -1))
    expect(slanted.area).toBeCloseTo(16, 1)
    expect(slanted.points.every(([, , z]) => Math.abs(z) === 1)).toBe(true)
    const steps = await mesh((x, y) => Math.floor(x + 0.013) + Math.floor(y - 0.021), { columns: 30, rows: 30 })
    expect(steps.area).toBeCloseTo(16, 1)
  })

  it('does not cut a steep but continuous slope', async () => {
    const facts = await mesh(x => Math.tanh(200 * (x - 0.03)))
    expect(facts.triangles).toBe(2 * 40 * 40)
    const ridge = await mesh((x, y) => Math.abs(x - 0.03) + Math.abs(y))
    expect(ridge.triangles).toBe(2 * 40 * 40)
  })

  it('does not cut a narrow peak on a flat surface', async () => {
    const wide = { x: [-10, 10], y: [-10, 10] } as const
    for (const narrow of [1, 4, 10, 100]) {
      for (const centre of [0, 0.13]) {
        const facts = await mesh((x, y) => Math.exp(-narrow * ((x - centre) ** 2 + y ** 2)), wide)
        expect(facts.triangles).toBe(2 * 40 * 40)
      }
    }
    // A step on the same flat surface is still a step
    const block = await mesh((x, y) => (Math.abs(x - 0.1) < 0.7 && Math.abs(y - 0.1) < 0.7 ? 1 : 0), wide)
    expect(block.points.every(([, , z]) => z === 0 || z === 1)).toBe(true)
    expect(block.area).toBeCloseTo(400, 0)
  })

  it('stops next to a pole instead of joining both sides', async () => {
    for (const columns of [40, 41]) {
      for (const f of [(x: number) => 1 / x, (x: number) => 1 / x ** 2]) {
        const facts = await mesh(f, { columns })
        const highest = f(4 / columns / (columns % 2 === 0 ? 1 : 2))
        expect(Math.max(...facts.points.map(p => Math.abs(p[2])))).toBeLessThanOrEqual(highest * (1 + 1e-9))
        // The strip of cells at the pole is empty
        expect(facts.triangles).toBe(2 * 40 * (columns % 2 === 0 ? 38 : 40))
      }
    }
  })

  it('goes to the border of the domain: a hemisphere has the area 2π', async () => {
    const facts = await mesh((x, y) => Math.sqrt(1 - x * x - y * y), { x: [-1.1, 1.13], y: [-1.12, 1.1], columns: 80, rows: 80 })
    expect(Math.abs(facts.area / (2 * Math.PI) - 1)).toBeLessThan(0.01)
    expect(facts.isOriented).toBe(true)
    for (const [index, p] of facts.points.entries()) {
      expect(Math.hypot(...p)).toBeCloseTo(1, 6)
      if (p[2] > 0.05) expect(distance(facts.normals[index], p)).toBeLessThan(1e-3)
    }
  })

  it('is empty when there is no value, and flat when there is one', async () => {
    expect((await mesh(() => NaN)).triangles).toBe(0)
    expect((await mesh(() => 7)).area).toBeCloseTo(16, 9)
  })
})
