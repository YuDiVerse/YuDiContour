import { expect, it } from 'vitest'
import type { SceneObjectOf } from '../../src/core/board/scene'
import { curveInMotion, type Place } from '../../src/render2d/objects'

const placeWith = (scale: number): Place => ({ toScreen: { origin: [0, 0], basis: [[scale, 0], [0, -scale]] }, visible: { min: [0, 0], max: [100, 100] }, pixel: 1 })
const curveOf = (count: number): SceneObjectOf<'curve'> => ({
  type: 'curve', source: 'plot', color: '#ff0000', dimension: 2, ends: Uint32Array.of(count),
  points: Float64Array.from({ length: 2 * count }, (_, index) => { const x = (index >> 1) / count; return index % 2 === 0 ? x : Math.sin(6 * x) }),
})

it('leaves out points that nobody sees when a curve comes again in a picture that moves, and only once for near scales', () => {
  const curve = curveOf(5000)
  expect(curveInMotion(curve, placeWith(50))).toBe(curve)
  const { points } = curveInMotion(curve, placeWith(50))
  expect(points.length).toBeLessThan(200)
  expect([...points.slice(0, 2), ...points.slice(-2)]).toEqual([...curve.points.slice(0, 2), ...curve.points.slice(-2)])
  for (const scale of [64, 55, 30]) expect(curveInMotion(curve, placeWith(scale)).points).toBe(points)
  // Nearer, one sees more
  expect(curveInMotion(curve, placeWith(500)).points.length).toBeGreaterThan(points.length)
})

it('takes a short curve, and one that is new in each picture, as it is', () => {
  const short = curveOf(50)
  for (let picture = 0; picture < 3; picture++) expect(curveInMotion(short, placeWith(50))).toBe(short)
  const curve = curveOf(500)
  const changed = { ...curve, points: curve.points.slice() }
  expect([curve, changed].map(one => curveInMotion(one, placeWith(50)))).toEqual([curve, changed])
})
