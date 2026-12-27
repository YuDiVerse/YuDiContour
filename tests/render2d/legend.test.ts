import { describe, expect, it } from 'vitest'
import type { Scene } from '../../src/core/board/scene'
import type { Box } from '../../src/core/math/curve'
import type { Vec2 } from '../../src/core/math/vec'
import { Corners } from '../../src/core/text/place'
import { axisNamesOf } from '../../src/render2d/legend'

const widthOf = (text: string) => 6 * text.length
const named = (...axes: string[]) => [{ type: 'legend', title: '', entries: [], axes }] as unknown as Scene
const box: Box<Vec2> = { min: [0, 0], max: [400, 300] }
const namesIn = (scene: Scene, area = box, covers: Box<Vec2>[] = []) => axisNamesOf(scene, area, new Corners(area, covers), widthOf)

describe('the names of the axes', () => {
  it('stand at the right end and at the top', () => {
    const [across, up] = namesIn(named('step', 'height'))
    expect(across).toMatchObject({ text: 'step →', x: 400 - 14 - 36 })
    expect(across.y).toBeGreaterThan(280)
    expect(up).toMatchObject({ text: '↑ height', x: 14 })
    expect(up.y).toBeLessThan(20)
  })
  it('are left out in a small frame', () => {
    expect(namesIn(named('step', 'height'), { min: [0, 0], max: [150, 300] })).toEqual([])
  })
  it('are shortened when they are wider than the frame', () => {
    const [, up] = namesIn(named('x', 'share that contains the true mean of all'), { min: [0, 0], max: [180, 200] })
    expect(up.text).toMatch(/^↑ share that .*…$/)
    expect(up.width).toBeLessThanOrEqual(180 - 28)
  })
  it('stand beside and below the buttons over the frame', () => {
    const buttons: Box<Vec2>[] = [{ min: [12, 4], max: [160, 44] }, { min: [336, 140], max: [388, 290] }]
    const [across, up] = namesIn(named('step', 'height'), box, buttons)
    expect(up.y).toBeGreaterThan(50)
    expect(across.x + across.width).toBeLessThan(330)
    expect(across.y).toBeGreaterThan(270)
  })
  it('are three rows in space', () => {
    const names = namesIn(named('a', 'b', 'c'))
    expect(names.map(({ text }) => text)).toEqual(['x: a', 'y: b', 'z: c'])
    expect(names[1].y - names[0].y).toBe(18)
  })
})
