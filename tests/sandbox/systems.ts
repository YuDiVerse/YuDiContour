import { beforeAll, describe, expect, it } from 'vitest'
import { axesOf } from '../../bench/cases'
import type { Session } from '../../sandbox/session'
import { newCoordinates, straightAxes, systemsIn, type ShownCoordinates } from '../../src/core/board/coordinates'
import { drawnOf, isScene } from '../../src/core/board/scene'
import type { Mode } from '../../src/core/board/schema'
import { DRAWING_FUNCTIONS } from '../../src/core/code/drawing'
import { needsSpace } from '../../src/core/code/reference'
import { startPython, VIEW_2D, VIEW_3D } from './python'

/** Every drawing function in every system of a mode. The modes are two files, because they are many runs. */

let session: Session

/** Runs an example in other coordinates. Its formulas get the names that the message asks for. */
function run(code: string, mode: Mode, coordinates: ShownCoordinates) {
  const view = mode === '3d' ? VIEW_3D : VIEW_2D
  const once = (text: string) => session.run({ id: 1, frame: 'f', code: text, sliders: {}, axes: axesOf(view), view, draft: true, coordinates })
  const first = once(code)
  const names = /has the variables? (\w+(?: and \w+)*)/.exec(first.error?.message ?? '')?.[1].split(' and ')
  if (!names) return first
  return once(code.replace(/(['"])([^'"]*)\1/g, (_, quote: string, text: string) => quote + text.replace(/\b[xyz]\b/g, letter => names['xyz'.indexOf(letter)] ?? letter) + quote))
}

/** What a function says when it does not draw. Any other message is a mistake of ours. */
const REASONS = /is not drawn in .*, because |needs a frame in 2D|has no place on a logarithmic axis\. Give it a start/

const systems = (mode: Mode): [string, ShownCoordinates][] => systemsIn(mode).flatMap(type => {
  const one = newCoordinates(type, mode)
  return [[type, one], [`${type}, bends shapes`, { ...one, bendsShapes: true }], [`${type}, straight axes`, { ...one, straight: straightAxes(one, mode, null) }]] as [string, ShownCoordinates][]
})

export function testSystems(mode: Mode): void {
  beforeAll(async () => { ({ session } = await startPython()) }, 60_000)

  describe.each(DRAWING_FUNCTIONS.filter(one => mode === '3d' || !needsSpace(one)))('$name', one => {
    it.each(systems(mode))('draws in %s coordinates or says why not', (_, coordinates) => {
      for (const code of one.examples) {
        const { error, scene, warnings } = run(code, mode, coordinates)
        expect(isScene(scene)).toBe(true)
        if (error) expect(error.message).toMatch(REASONS)
        else expect(drawnOf(scene).length + warnings.length, code).toBeGreaterThan(0)
      }
    })
  })
}
