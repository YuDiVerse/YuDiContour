import { describe, expect, it } from 'vitest'
import type { Scene } from '../../src/core/board/scene'
import type { Box } from '../../src/core/math/curve'
import type { Vec2 } from '../../src/core/math/vec'
import { axisNamesOf, besideNames } from '../../src/render2d/legend'

const widthOf = (text: string) => 6 * text.length
const named = (...axes: string[]) => [{ type: 'legend', title: '', entries: [], axes }] as unknown as Scene
const box: Box<Vec2> = { min: [0, 0], max: [400, 300] }
const label = (text: string, x: number, y: number) => ({ text, x, y, width: widthOf(text), height: 12, axis: 1 as const })

describe('the names of the axes', () => {
  it('stand at the right end and at the top', () => {
    const [across, up] = axisNamesOf(named('step', 'height'), box, widthOf)
    expect(across).toMatchObject({ text: 'step →', x: 400 - 10 - 36 })
    expect(across.y).toBeGreaterThan(280)
    expect(up).toMatchObject({ text: '↑ height', x: 10 })
    expect(up.y).toBeLessThan(20)
  })
  it('are left out in a small frame', () => {
    expect(axisNamesOf(named('step', 'height'), { min: [0, 0], max: [150, 300] }, widthOf)).toEqual([])
  })
  it('take the place of the numbers that they would cover', () => {
    const names = axisNamesOf(named('step', 'height'), box, widthOf)
    const numbers = [label('14', 30, 20), label('12', 30, 60), label('30', 380, 290), label('14', 200, 16)]
    expect(besideNames(numbers, names).map(({ x, y }) => [x, y])).toEqual([[30, 60], [200, 16]])
  })
})
