// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { newCoordinates, type ShownCoordinates } from '../../src/core/board/coordinates'
import { apply, reverse } from '../../src/core/math/affine'
import type { Lines } from '../../src/core/math/lines'
import type { Vec2 } from '../../src/core/math/vec'
import { gridFor, type BentGrid } from '../../src/render2d/bent'
import { gridLinesOf, labelsOf, type GridPlace } from '../../src/render2d/grid'

const visible = { min: [0, 0] as Vec2, max: [1000, 600] as Vec2 }
const placeAt = (x: number, y: number, zoom: number): GridPlace => ({ toScreen: { origin: [500 - x * zoom, 300 + y * zoom], basis: [[zoom, 0], [0, -zoom]] }, visible, gridStep: 1 })
const widthOf = (text: string) => 7 * text.length
const polar = (place: GridPlace, angles: 'pi' | 'degrees' = 'degrees') => gridFor(place, { type: 'polar' }, undefined, angles).bent!
const partsOf = ({ points, ends }: Lines) => [...ends].map((end, index) => Array.from({ length: end - (ends[index - 1] ?? 0) }, (_, at): Vec2 => [points[2 * ((ends[index - 1] ?? 0) + at)], points[2 * ((ends[index - 1] ?? 0) + at) + 1]]))
const linesIn = ({ groups }: BentGrid) => groups.flatMap(({ lines }) => partsOf(lines))
const isRay = (line: Vec2[]) => line.length === 2 && Math.abs(line[0][0] * line[1][1] - line[0][1] * line[1][0]) < 1e-9 * Math.hypot(...line[1]) ** 2
const degrees = ([x, y]: Vec2) => (Math.atan2(y, x) * 180 / Math.PI + 360) % 360

/** From near the middle to far away from it, small and large. */
const PLACES = [[0, 0, 50], [0, 0, 0.02], [0, 0, 3000], [3, 2, 60], [30, 12, 60], [-400, 100, 60], [0, -5, 90], [1e4, 1e4, 60]].map(([x, y, zoom]) => placeAt(x, y, zoom))

describe('the polar grid', () => {
  it('has circles at whole steps, as round as the screen can show', () => {
    for (const place of PLACES) {
      const circles = linesIn(polar(place)).filter(line => !isRay(line))
      expect(circles.length).toBeGreaterThan(0)
      expect(circles.length).toBeLessThan(140)
      const zoom = place.toScreen.basis[0][0]
      for (const line of circles) {
        const r = Math.hypot(...line[0])
        expect(Math.abs(r - Number(r.toPrecision(6)))).toBeLessThan(1e-9 * r)
        line.slice(1).forEach(([x, y], index) => {
          const [before] = [line[index]]
          expect((r - Math.hypot((x + before[0]) / 2, (y + before[1]) / 2)) * zoom).toBeLessThan(0.11)
        })
      }
    }
  })

  it('has few rays near the middle, and never two of them nearer than a finger', () => {
    for (const unit of ['pi', 'degrees'] as const) {
      for (const place of PLACES) {
        const zoom = place.toScreen.basis[0][0]
        const rays = linesIn(polar(place, unit)).filter(isRay)
        const angles = [...rays.map(ray => ({ angle: degrees(ray[1]), from: Math.hypot(...ray[0]) })), { angle: 0, from: 0 }]
        for (const one of angles) {
          for (const other of angles) {
            const apart = Math.abs(one.angle - other.angle) * Math.PI / 180
            // The four in the middle meet there
            if (one === other || apart < 1e-9 || Math.max(one.from, other.from) < 1e-9) continue
            expect(Math.max(one.from, other.from) * Math.min(apart, 2 * Math.PI - apart) * zoom).toBeGreaterThan(20)
          }
        }
      }
    }
    // Four in the middle, with the axis
    expect(linesIn(polar(placeAt(0, 0, 50))).filter(isRay).filter(([start]) => Math.hypot(...start) < 0.01).length).toBe(3)
  })

  it('writes each angle on its ray and each radius at its circle', () => {
    for (const place of PLACES) {
      const back = reverse(place.toScreen)!
      const labels = polar(place).labels(widthOf)
      const angles = labels.filter(({ axis }) => axis === 1)
      expect(angles.length).toBeGreaterThan(0)
      for (const { text, x, y } of angles) {
        expect(text === '0' || text.endsWith('°')).toBe(true)
        const apart = Math.abs(degrees(back.point([x, y])) - Number(text.replace('°', '')))
        expect(Math.min(apart, 360 - apart)).toBeLessThan(1e-6)
        expect(x > 0 && x < 1000 && y > 0 && y < 600).toBe(true)
      }
      const radii = labels.filter(({ axis }) => axis === 0)
      expect(radii.length).toBeGreaterThan(1)
      // Beside its circle, not further away than the text needs
      for (const { text, x, y, width } of radii) {
        const zoom = place.toScreen.basis[0][0]
        expect(Math.abs(Math.hypot(...back.point([x, y])) - Number(text)) * zoom).toBeLessThan(width / 2 + 16)
      }
    }
  })

  it('writes angles as parts of π too', () => {
    expect(polar(placeAt(0, 0, 50), 'pi').labels(widthOf).filter(({ axis }) => axis === 1).map(({ text }) => text)).toEqual(expect.arrayContaining(['π/2', 'π', '3π/2']))
  })
})

describe('the grid of the other systems', () => {
  const log: ShownCoordinates = { type: 'logarithmic', x: true, y: false, base: 10 }

  it('has the powers of the base at whole places, and no zero', () => {
    const { place, bent } = gridFor(placeAt(0, 0, 100), log, undefined, 'pi')
    expect(bent).toBeUndefined()
    const labels = labelsOf(place, widthOf)
    const back = reverse(place.toScreen)!
    for (const { text, x } of labels.filter(({ axis, text }) => axis === 0 && !text.includes('10⁻') && !text.includes('10⁵'))) expect(10 ** back.point([x, 0])[0]).toBeCloseTo(Number(text), 6 - Math.log10(Number(text)))
    expect(labels.filter(({ axis }) => axis === 0).map(({ text }) => text)).toEqual(expect.arrayContaining(['0.01', '1', '100']))
    expect(labels.filter(({ axis }) => axis === null)).toEqual([])
    // The numbers of the other axis stand at the border, because the line at 1 is no axis
    expect(labels.filter(({ axis }) => axis === 1).every(({ x }) => x < 60)).toBe(true)
    // 2, 3, ... are nearer and nearer
    expect(gridLinesOf(place).some(({ from, to }) => from[0] === to[0] && Math.abs(from[0] - (500 + 100 * Math.log10(5))) < 1e-9)).toBe(true)
  })

  it('has straight axes where the frame says they are', () => {
    const { place, bent } = gridFor(placeAt(0, 0, 100), { type: 'polar', straight: { shift: [-3, -2], scale: [2, 0.5] } }, undefined, 'degrees')
    expect(bent).toBeUndefined()
    const labels = labelsOf(place, widthOf)
    const back = reverse(place.toScreen)!
    expect(apply(place.toScreen, [1, 0])).toEqual([500 - 100, 300 + 200])
    const angles = labels.filter(({ axis }) => axis === 1)
    expect(angles.length).toBeGreaterThan(2)
    for (const { text, y } of angles) expect(back.point([0, y])[1] * 180 / Math.PI).toBeCloseTo(Number(text.replace('°', '')), 6)
  })

  it('is bent on the way to straight axes, and is what Python gave for an own mapping', () => {
    const half = gridFor(placeAt(0, 0, 50), { type: 'polar', straight: { shift: [0, 0], scale: [1, 1] }, bend: 0.5 }, undefined, 'pi').bent!
    // r = 2 and θ = π lie at (-2, 0) and at (2, π), so at (0, π/2) between them
    expect(linesIn(half).flat().some(([x, y]) => Math.hypot(x, y - Math.PI / 2) < 0.1)).toBe(true)
    const grid = { type: 'grid' as const, dimension: 2 as const, points: Float64Array.of(1, 1, 2, 3), ends: Uint32Array.of(2), axes: Uint8Array.of(1), labels: [{ text: '7', at: [1, 1], axis: 1 }] }
    const own = gridFor(placeAt(0, 0, 50), newCoordinates('own', '2d'), grid, 'pi').bent!
    expect(linesIn(own)).toEqual([[[1, 1], [2, 3]]])
    expect(own.labels(widthOf)).toEqual([{ text: '7', x: 550, y: 250, width: 7, height: 12, axis: 1 }])
    expect(linesIn(gridFor(placeAt(0, 0, 50), newCoordinates('own', '2d'), undefined, 'pi').bent!)).toEqual([])
  })
})
