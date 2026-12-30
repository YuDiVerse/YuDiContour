import { beforeAll, describe, expect, it } from 'vitest'
import type { Session } from '../../sandbox/session'
import { axesOf, slidersOf } from '../../src/core/board/inputs'
import type { Scene, SceneObjectOf } from '../../src/core/board/scene'
import { exampleBoard } from '../../src/examples/examples'
import { STAGED } from '../../src/features/home/scenes'
import type { SeenIn } from '../../src/runtime/protocol'
import { startPython } from './python'

/** The start page draws its scenes without Python. When a visitor opens the board, it has to be the same picture. */

/** All of space that the scenes need. The path of the Lorenz example goes up to 55, and curves end at the edge of the view. */
const VIEW: SeenIn = {
  mode: '3d',
  seen: { toScreen: { origin: [0, 0, 0], basis: [[15, 0, 0], [0, 15, 0], [0, 0, 15]] }, visible: { min: [-1200, -1200, -1200], max: [1200, 1200, 1200] } },
}

let session: Session
beforeAll(async () => { ({ session } = await startPython()) }, 60_000)

const ofType = <Type extends Scene[number]['type']>(scene: Scene, type: Type) => scene.filter((one): one is SceneObjectOf<Type> => one.type === type)
const farthest = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  expect(a.length).toBe(b.length)
  let most = 0
  for (let at = 0; at < a.length; at++) most = Math.max(most, Math.abs(a[at] - b[at]))
  return most
}
/** The smallest and the largest x, y and z. */
const boxOf = (points: Float64Array) => [0, 1, 2].flatMap(axis => {
  const values = points.filter((_, at) => at % 3 === axis)
  return [values.reduce((a, b) => Math.min(a, b)), values.reduce((a, b) => Math.max(a, b))]
})

describe.each(STAGED)('the scene $name', ({ name, slider, make }) => {
  const [frame] = exampleBoard(name)!.frames
  const { value, min, max, step } = frame.parameters.find(one => one.name === slider)!
  const between = min + step * Math.round((max - min) / 3 / step)

  it.each([value, between])('is what the example draws, with the slider at %s', now => {
    const { error, scene } = session.run({
      id: 1, frame: frame.id, code: frame.code, sliders: { ...slidersOf(frame), [slider]: now }, axes: axesOf(frame), view: VIEW, draft: false,
    })
    expect(error).toBeNull()
    const mine = make(now)
    const kinds = (all: Scene) => all.map(one => `${one.type} ${'color' in one ? one.color : ''}`).sort()
    expect(kinds(mine)).toEqual(kinds(scene))

    ofType(mine, 'mesh').forEach((one, index) => {
      const other = ofType(scene, 'mesh')[index]
      expect(one.grid).toBe(other.grid)
      expect(farthest(one.positions, other.positions)).toBeLessThan(1e-6)
    })
    ofType(mine, 'points').forEach((one, index) => {
      const other = ofType(scene, 'points')[index]
      expect(one.size).toBe(other.size)
      expect(farthest(one.points, other.points)).toBeLessThan(1e-6)
    })
    ofType(mine, 'vector').forEach((one, index) => expect(farthest(one.end, ofType(scene, 'vector')[index].end)).toBeLessThan(1e-9))
    ofType(mine, 'formula').forEach((one, index) => {
      const other = ofType(scene, 'formula')[index]
      expect(one.formula).toBe(other.formula)
      expect(farthest(one.position!, other.position!)).toBeLessThan(1e-9)
    })
    // Python's curve has other points on the same path
    ofType(mine, 'curve').forEach((one, index) => {
      const [a, b] = [boxOf(one.points), boxOf(ofType(scene, 'curve')[index].points)]
      const size = Math.max(a[1] - a[0], a[3] - a[2], a[5] - a[4])
      expect(farthest(a, b)).toBeLessThan(0.02 * size)
    })
  })
})
