import { describe, expect, it } from 'vitest'
import { SIDES, wayTo } from '../../../src/core/board/text'
import type { Box } from '../../../src/core/math/curve'
import type { Vec2 } from '../../../src/core/math/vec'
import { areNear, boxAt, Corners, freeSide, overlaps, withoutOverlaps, type Around } from '../../../src/core/text/place'

const visible: Box<Vec2> = { min: [0, 0], max: [400, 300] }
const nothing: Around = { visible, taken: [], lines: [], points: [] }

it('puts a text on each side of its point', () => {
  // 40 pixels wide and 20 high, 10 pixels away. On a slanted way the distance has two parts
  const part = 10 * Math.SQRT1_2
  expect(Object.fromEntries(SIDES.map(side => [side, wayTo(side, [40, 20], 10)]))).toEqual({
    center: [0, 0], above: [0, -20], below: [0, 20], left: [-30, 0], right: [30, 0],
    'above left': [-20 - part, -10 - part], 'above right': [20 + part, -10 - part], 'below left': [-20 - part, 10 + part], 'below right': [20 + part, 10 + part],
  })
})

describe('a text that looks for its side', () => {
  const size: Vec2 = [60, 20]
  const at = (point: Vec2, side: ReturnType<typeof freeSide>) => {
    const [x, y] = wayTo(side, size, 6)
    return boxAt([point[0] + x, point[1] + y], size)
  }
  it('stands above on the right when nothing is there', () => {
    expect(freeSide([200, 150], size, 6, nothing)).toBe('above right')
  })
  it('stays in the frame', () => {
    for (const point of [[395, 150], [5, 5], [395, 295], [200, 3]] as Vec2[]) {
      const { min, max } = at(point, freeSide(point, size, 6, nothing))
      expect(min[0] >= 0 && min[1] >= 0 && max[0] <= 400 && max[1] <= 300).toBe(true)
    }
  })
  it('does not lie on another text or on a line, when there is another side', () => {
    const taken = [boxAt([240, 130], [60, 20])]
    const lines: Around['lines'] = [[[200, 150], [100, 50]]]
    const side = freeSide([200, 150], size, 6, { ...nothing, taken, lines })
    expect(areNear(at([200, 150], side), taken[0])).toBe(false)
    expect(side).toBe('below right')
  })
  it('stays where it is as long as another side is only a little better', () => {
    expect(freeSide([200, 150], size, 6, nothing, 'below left')).toBe('below left')
    expect(freeSide([200, 150], size, 6, { ...nothing, taken: [boxAt([160, 170], [60, 20])] }, 'below left')).toBe('above right')
  })
})

it('leaves out what lies on an earlier one, and not more', () => {
  // Five names, 30 pixels wide and 20 apart: every second one has room
  const boxes = [0, 20, 40, 60, 80].map(x => boxAt([x, 0], [30, 10]))
  expect([...overlaps(boxes)]).toEqual([[0, 1], [1, 2], [2, 3], [3, 4]])
  expect(withoutOverlaps(boxes)).toEqual([true, false, true, false, true])
  expect(withoutOverlaps([...boxes].reverse())).toEqual([true, false, true, false, true])
  expect([...overlaps([boxAt([0, 0], [30, 10]), boxAt([10, 20], [30, 10])])]).toEqual([])
})

describe('the corners of a frame', () => {
  it('stack what comes, away from the corner', () => {
    const corners = new Corners(visible)
    expect(corners.put('top left', [100, 20])).toEqual({ min: [10, 10], max: [110, 30] })
    expect(corners.put('top left', [50, 20])).toEqual({ min: [10, 36], max: [60, 56] })
    expect(corners.put('bottom right', [100, 20])).toEqual({ min: [290, 270], max: [390, 290] })
    expect(corners.put('bottom right', [100, 20])).toEqual({ min: [290, 244], max: [390, 264] })
  })
  it('go the shorter way around buttons', () => {
    const wide: Box<Vec2> = { min: [12, 4], max: [160, 44] }
    const high: Box<Vec2> = { min: [336, 130], max: [388, 290] }
    const corners = new Corners(visible, [wide, high])
    expect(corners.placeFor('top left', [50, 40]).min).toEqual([10, 50])
    expect(corners.placeFor('bottom right', [100, 20]).max).toEqual([330, 290])
    // Without room beside them, it stands above
    expect(corners.placeFor('bottom right', [330, 20]).max[1]).toBeLessThanOrEqual(124)
  })
  it('move a text below another one when it is too wide', () => {
    const corners = new Corners(visible)
    corners.put('top right', [300, 30])
    expect(corners.put('top left', [100, 20]).min[1]).toBe(46)
  })
})
