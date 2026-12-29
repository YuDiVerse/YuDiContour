import { beforeAll, describe, expect, it } from 'vitest'
import type { Session } from '../../sandbox/session'
import { frameSchema } from '../../src/core/board/schema'
import { slidersOf, axesOf } from '../../src/core/board/inputs'
import { DATASETS } from '../../src/core/data/datasets'
import { EXAMPLES, exampleBoard } from '../../src/examples/examples'
import { startPython, VIEW_2D, VIEW_3D } from './python'

let session: Session
beforeAll(async () => { ({ session } = await startPython()) }, 60_000)

describe('every example', () => {
  it.each(EXAMPLES.map(({ name }) => name))('%s runs fast and without a warning, at both ends of its sliders too', name => {
    const [frame] = exampleBoard(name)!.frames
    expect(frameSchema.safeParse(frame).success).toBe(true)
    const run = (sliders: Record<string, number>) => {
      const { error, warnings, scene } = session.run({
        id: 1, frame: frame.id, code: frame.code, sliders, axes: axesOf(frame), view: frame.mode === '2d' ? VIEW_2D : VIEW_3D, center: [0, 0, 0], draft: false, coordinates: frame.coordinates,
      })
      expect({ error, warnings }).toEqual({ error: null, warnings: [] })
      expect(scene.length).toBeGreaterThan(0)
    }
    run(slidersOf(frame))
    const start = performance.now()
    run(slidersOf(frame))
    expect(performance.now() - start).toBeLessThan(1500)
    for (const { name: one, min, max } of frame.parameters) for (const value of [min, max]) run({ ...slidersOf(frame), [one]: value })
  })
})

describe('the first picture of the data that everybody has', () => {
  it.each(DATASETS)('of $name shows all of it', ({ start: { code, x, y } }) => {
    const { error, warnings, scene } = session.run({ id: 1, frame: 'a', code, sliders: {}, axes: axesOf(exampleBoard('ripple')!.frames[0]), view: VIEW_2D, draft: false })
    expect(error).toBeNull()
    // Two penguins have no numbers, and the user is told
    expect(warnings.filter(text => !text.includes('left out 2 rows with a missing value'))).toEqual([])
    const points = scene.flatMap(one => (one.type === 'points' ? [...one.points] : []))
    expect(points.length).toBeGreaterThan(20)
    points.forEach((value, index) => {
      const [least, most] = index % 2 === 0 ? x : y
      expect(value).toBeGreaterThanOrEqual(least - 1e-9)
      expect(value).toBeLessThanOrEqual(most + 1e-9)
    })
  })
})
