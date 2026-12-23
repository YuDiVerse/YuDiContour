import { describe, expect, it } from 'vitest'
import { frameAt, layoutOf, layoutOfMaximized, panned, placedFrame, visibleArea, zoomed } from '../../../src/core/board/layout'
import type { Frame, View } from '../../../src/core/board/schema'
import { apply, reverse } from '../../../src/core/math/affine'
import type { Vec2, Vec3 } from '../../../src/core/math/vec'
import { frame } from './helpers'

const SIZE = { width: 800, height: 600 }
const BOARD: View = { x: 0, y: 0, zoom: 10 }
const view = (x: number, y: number, zoom: number): View => ({ x, y, zoom })
const bounds = (x: number, y: number, width: number, height: number) => ({ x, y, width, height })
const basis = (i: Vec2, j: Vec2): Frame['basis'] => [[...i, 0], [...j, 0], [0, 0, 1]] as [Vec3, Vec3, Vec3]
const placedIn = (frames: Frame[], id: string, board = BOARD) => placedFrame(layoutOf(frames, board, SIZE), id)!

/** Three frames in each other. The two outer ones are zoomed, 2 and 3 times. */
const nested = [
  frame('outer', null, { bounds: bounds(-10, -10, 20, 20), view: view(0, 0, 2) }),
  frame('middle', 'outer', { origin: [1, 1, 0], bounds: bounds(0, 0, 5, 5), view: view(0, 0, 3) }),
  frame('inner', 'middle', { origin: [0.5, 0.5, 0], bounds: bounds(0, 0, 1, 1) }),
]

const near = (actual: Vec2, expected: Vec2) => {
  expect(actual[0]).toBeCloseTo(expected[0], 8)
  expect(actual[1]).toBeCloseTo(expected[1], 8)
}

describe('where frames lie', () => {
  it('goes through a zoomed and panned parent and comes back', () => {
    const { toScreen } = placedIn([
      frame('parent', null, { view: view(1, -1, 2) }),
      frame('child', 'parent', { origin: [3, 1, 0], basis: basis([1, 0], [1, 1]) }),
    ], 'child')
    // By hand: [1, 2] is at [6, 3], the parent shows that at [10, 8], and the board has 10 pixels per unit
    expect(apply(toScreen, [1, 2])).toEqual([500, 220])
    near(reverse(toScreen)!.point([500, 220]), [1, 2])
  })

  it('uses the zoom of every parent for the border of a frame that is three deep', () => {
    // By hand: [0, 0] and [1, 1] of the middle frame are [1, 1] and [4, 4] of the outer one, which doubles both
    const { border, toScreen, level } = placedIn(nested, 'inner')
    expect(border).toEqual([[420, 220], [480, 220], [480, 280], [420, 280]])
    expect(apply(toScreen, [0, 0])).toEqual([450, 250])
    expect(level).toBe(2)
  })

  it('gives the border of a frame in a skewed parent as a parallelogram', () => {
    const { border } = placedIn([
      frame('parent', null, { basis: basis([1, 0], [1, 1]) }), frame('child', 'parent', { bounds: bounds(0, 0, 2, 2) }),
    ], 'child')
    expect(border).toEqual([[420, 280], [440, 280], [420, 300], [400, 300]])
  })

  it('knows what the window and the frames around leave visible', () => {
    // The outer frame is 200 pixels wide around the middle of the window
    const frames = [frame('outer', null, { bounds: bounds(-10, -10, 20, 20) }), frame('child', 'outer', { bounds: bounds(5, 5, 20, 3) }), frame('away', 'outer', { bounds: bounds(11, 0, 1, 1) })]
    expect(placedIn(frames, 'child').clip).toEqual({ min: [450, 220], max: [500, 250] })
    expect(placedIn(frames, 'away').clip).toBeNull()
    expect(placedIn(frames, 'outer', { ...BOARD, x: 45 }).clip).toEqual({ min: [0, 200], max: [50, 400] })
  })

  it('cuts a frame with the slanted sides of the frames around it', () => {
    // The parent turns by 45 degrees, so the middle frame is the diamond |x| + |y| <= 40 around the middle of the window
    const frames = [
      frame('parent', null, { basis: basis([1, 1], [-1, 1]), bounds: bounds(-20, -20, 40, 40) }),
      frame('middle', 'parent', { bounds: bounds(-2, -2, 4, 4) }), frame('inner', 'middle', { bounds: bounds(0, 0, 9, 9) }),
      frame('beside', 'middle', { basis: basis([1, -1], [1, 1]), bounds: bounds(2.1, 0, 1, 1) }),
    ]
    const areaOf = (id: string, board = BOARD) => visibleArea(placedIn(frames, id, board))
    const inner = new Set(areaOf('inner').map(point => point.map(value => Math.round(value) + 0).join()))
    // By hand: the upper corner of the diamond, a square from the middle up to 40 pixels above it
    expect([...inner].sort()).toEqual(['380,280', '400,260', '400,300', '420,280'])
    expect(areaOf('beside')).toEqual([])
    // Only an empty corner of the rectangle around the diamond is left in the window
    const away = { ...BOARD, x: 43, y: 33 }
    expect(placedIn(frames, 'middle', away).clip).not.toBeNull()
    expect(areaOf('middle', away)).toEqual([])
  })

  it('draws a frame after the ones around it, and has no place for what is inside a 3D frame', () => {
    const { frames } = layoutOf([nested[2], nested[1], nested[0], frame('space', null, { mode: '3d' }), frame('inside', 'space', { mode: '3d' })], BOARD, SIZE)
    expect(frames.map(placed => placed.frame.id)).toEqual(['outer', 'middle', 'inner', 'space'])
  })

  it('shows a maximized frame alone, with the shape that it has on the board', () => {
    const frames = [
      frame('parent', null, { basis: basis([2, 0], [1, 1]), view: view(5, 5, 3) }),
      frame('child', 'parent', { basis: basis([0, 1], [1, 0]) }), frame('inner', 'child', { bounds: bounds(1, 0, 1, 1) }),
    ]
    const layout = layoutOfMaximized(frames, 'child', view(1, 1, 50), SIZE)
    expect(layout.frames.map(placed => placed.frame.id)).toEqual(['child', 'inner'])
    // By hand: [0, 1] of the parent is its j, and [1, 0] its i. The zoom of the parent is not a part of the shape
    const { toScreen, clip } = layout.frames[0]
    near(apply(toScreen, [1, 1]), [400, 300])
    near(apply(toScreen, [2, 1]), [450, 250])
    near(apply(toScreen, [1, 2]), [500, 300])
    expect(clip).toEqual({ min: [0, 0], max: [800, 600] })
    // [1, 0] of the maximized frame is one j before the middle
    near(layout.frames[1].border[3], [300, 300])
  })
})

describe('picking', () => {
  const at = (x: number, y: number, frames = nested) => frameAt(layoutOf(frames, BOARD, SIZE), [x, y])?.frame.id

  it('finds the frame that is drawn on top', () => {
    expect(at(450, 250)).toBe('inner')
    expect(at(410, 290)).toBe('middle')
    expect(at(310, 210)).toBe('outer')
    expect(at(5, 5)).toBeUndefined()
    expect(at(400, 300, [frame('below'), frame('above')])).toBe('above')
  })

  it('does not find the part of a frame that its parent cuts off', () => {
    const frames = [frame('outer', null, { bounds: bounds(-1, -1, 2, 2) }), frame('inner', 'outer', { bounds: bounds(0, 0, 9, 9) })]
    expect(at(405, 295, frames)).toBe('inner')
    expect(at(450, 295, frames)).toBeUndefined()
  })
})

describe('looking around', () => {
  const inner = frame('inner', 'outer', { origin: [2, 0, 0], basis: basis([1, 0.5], [-0.5, 1]), view: view(0, 1, 0.5), bounds: bounds(0, -2, 4, 4) })
  const outer = frame('outer', null, { origin: [1, 0, 0], view: view(1, -1, 2) })
  const board = { x: 2, y: 1, zoom: 50 }
  const shown = (one: Frame) => placedIn([outer, one], 'inner', board).toScreen

  it('zooms at the pointer', () => {
    const p: Vec2 = [430, 210]
    const before = apply(shown(inner), [3, -2])
    const next = zoomed(inner.view, shown(inner), p, 3, [0.1, 10])
    expect(next.zoom).toBeCloseTo(1.5, 12)
    // Everything moves away from the pointer, three times as far
    near(apply(shown({ ...inner, view: next }), [3, -2]), [p[0] + 3 * (before[0] - p[0]), p[1] + 3 * (before[1] - p[1])])
    // By hand: the pointer is at [2.6, 2.8], and that point stays when a unit takes 100 pixels
    const { x, y } = zoomed(board, layoutOf([], board, SIZE).board!, p, 2, [1, 1000])
    near([x, y], [2.3, 1.9])
  })

  it('stops at the limits, and also zooms with base vectors on one line', () => {
    expect(zoomed(inner.view, shown(inner), [0, 0], 1e9, [0.1, 10]).zoom).toBe(10)
    const flat = { ...inner, basis: basis([1, 1], [2, 2]) }
    expect(zoomed(flat.view, shown(flat), [9, 9], 2, [0.1, 10])).toEqual({ x: 0, y: 1, zoom: 1 })
    expect(panned(flat.view, shown(flat), [0, 0], [5, 5])).toBeNull()
  })

  it('moves the content with the pointer', () => {
    const [x, y] = apply(shown(inner), [1, 1])
    const next = panned(inner.view, shown(inner), [400, 300], [437, 281])!
    near(apply(shown({ ...inner, view: next }), [1, 1]), [x + 37, y - 19])
  })
})
