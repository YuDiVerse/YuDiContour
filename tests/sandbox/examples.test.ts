import { beforeAll, describe, expect, it } from 'vitest'
import type { Session } from '../../sandbox/session'
import { frameSchema } from '../../src/core/board/schema'
import { slidersOf, axesOf } from '../../src/core/board/inputs'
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
        id: 1, frame: frame.id, code: frame.code, sliders, axes: axesOf(frame), view: frame.mode === '2d' ? VIEW_2D : VIEW_3D, draft: false,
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
