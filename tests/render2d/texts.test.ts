import { describe, expect, it } from 'vitest'
import { layoutOfMaximized } from '../../src/core/board/layout'
import type { Scene, WordsObject } from '../../src/core/board/scene'
import type { Vec2, Vec3 } from '../../src/core/math/vec'
import { drawText, TextPlacer, type PlaceOrder } from '../../src/render2d/texts'
import { SvgContext } from '../../src/export/svg'
import { screenSpace } from '../../src/render3d/screen'
import { frame } from '../core/board/helpers'

/** A frame that fills 400 × 300 pixels, with zero in the middle and 20 pixels for a unit. In jsdom a letter is 0.55 of the size wide. */
const SIZE = { width: 400, height: 300 }
const words = (text: string, more: Partial<WordsObject>): WordsObject => ({ type: 'text', text, size: 10, ...more })

const flat = frame('flat')
const solid = frame('solid', null, { mode: '3d', camera: { position: [0, -10, 0], target: [0, 0, 0] } })

function placerOf(which = flat) {
  const layout = layoutOfMaximized([which], which.id, { x: 0, y: 0, zoom: 20 }, SIZE)
  const [placed] = layout.frames
  const placer = new TextPlacer()
  return (scene: Scene, more: Partial<PlaceOrder> = {}) => placer.place({
    layout, spaces: which.mode === '3d' ? [screenSpace(placed, [which], 'z', 1)] : [], scenes: { [which.id]: scene }, colours: { warning: '#000000' },
    widthOf: text => 6 * text.length, isStill: true, ...more,
  }).get(placed)!
}

const near = (found: Vec2, wanted: Vec2) => found.forEach((value, axis) => expect(value).toBeCloseTo(wanted[axis], 3))

describe('the places of texts', () => {
  it('are at the side of their point that the code gives', () => {
    const place = placerOf()
    const at = (more: Partial<WordsObject>) => place([words('four', { position: [2, 3], ...more })]).texts[0]
    // The point is at (240, 90). The text is 22 wide, and 0.8 + 0.24 of its size high
    near(at({ side: 'center' }).middle, [240, 90])
    near(at({ side: 'right', distance: 5 }).middle, [240 + 11 + 5, 90])
    near(at({ side: 'above' }).middle, [240, 90 - 5.2])
    // A quarter turn changes the room that it needs
    near(at({ side: 'right', turn: 90 }).middle, [240 + 5.2, 90])
    // With units, 1 is as high as a unit of the frame
    expect(at({ side: 'center', size: 1, units: true }).size).toBeCloseTo(20, 9)
  })

  it('are found for a chart with a thousand long names', () => {
    // Each of them lies on all others: half a million pairs
    const names = Array.from({ length: 1000 }, (_, index) => words('a long name for one bar', { position: [index / 1000, 0], side: 'below', size: 14, yields: true }))
    expect(placerOf()(names).texts).toHaveLength(1)
  })

  it('hide as much of what is behind them as the code says', () => {
    const paintOf = (background: WordsObject['background'], opacity?: number) => {
      const [text] = placerOf()([words('a', { corner: 'top left', background, ...(opacity !== undefined && { opacity }) })]).texts
      const ctx = new SvgContext(SIZE, { font: '', measureText: () => ({ width: 5 }) } as unknown as CanvasRenderingContext2D)
      drawText(ctx as unknown as CanvasRenderingContext2D, text, text.middle, { text: '#000000', panel: '#ffffff', border: '#cccccc' }, 1)
      const root = new DOMParser().parseFromString(ctx.finish('', '', 400, 300), 'image/svg+xml')
      return ['path', 'text'].map(name => { const one = root.querySelector(name)!; return [one.getAttribute('fill'), Number(one.getAttribute('opacity') ?? 1)] })
    }
    expect(paintOf(true)).toEqual([['#ffffff', 0.8], ['#000000', 1]])
    expect(paintOf(0.5, 0.5)).toEqual([['#ffffff', 0.25], ['#000000', 0.5]])
    expect(paintOf('#ff0000')).toEqual([['#ff0000', 1], ['#000000', 1]])
  })

  it('are below each other in a corner, inside the free part of the window and beside the buttons', () => {
    const corner = (text: string) => words(text, { corner: 'top left', size: 20 })
    const [first, second] = placerOf()([corner('one'), corner('two')], { free: { min: [50, 20], max: [400, 300] } }).texts
    near(first.box.min, [60, 30])
    expect(second.box.min[1]).toBeGreaterThanOrEqual(first.box.max[1])
    const [below] = placerOf()([corner('one')], { covers: [{ min: [0, 0], max: [150, 40] }] }).texts
    expect(below.box.min[1]).toBeGreaterThanOrEqual(40)
  })

  it('make words in a corner break where the frame ends, and a long word smaller', () => {
    const [text] = placerOf()([words('some words '.repeat(12), { corner: 'top right', size: 20 })]).texts
    expect(text.box.min[0]).toBeGreaterThanOrEqual(0)
    expect(text.box.max[1] - text.box.min[1]).toBeGreaterThan(40)
  })

  it('look for a free side, and only change it when nothing moves', () => {
    const place = placerOf()
    const label = words('label', { position: [2, 2] })
    // The point is at (240, 110)
    const sideNow = (scene: Scene, isStill: boolean) => {
      const { middle: [x, y] } = place([...scene, label], { isStill }).texts[0]
      return `${y < 110 ? 'above' : 'below'} ${x < 240 ? 'left' : 'right'}`
    }
    expect(sideNow([], true)).toBe('above right')
    const wall: Scene = [{ type: 'vector', start: [2.2, 2.6], end: [6, 2.6], color: '#ff0000' }]
    expect(sideNow(wall, false)).toBe('above right')
    expect(sideNow(wall, true)).toBe('above left')
    // Nothing is in the way any more, but both sides are as good now
    expect(sideNow([], true)).toBe('above left')
  })

  it('keep two labels at the same place apart', () => {
    const { texts: [one, two], taken } = placerOf()([words('one', { position: [0, 0] }), words('two', { position: [0, 0] })])
    expect(one.box.min[0] >= two.box.max[0] || two.box.min[0] >= one.box.max[0] || one.box.min[1] >= two.box.max[1] || two.box.min[1] >= one.box.max[1]).toBe(true)
    expect(taken).toHaveLength(2)
  })

  it('make the names of a chart smaller when they would touch, and leave some out when that is not enough', () => {
    const chart = (count: number, step: number) => Array.from({ length: count }, (_, index) =>
      words('long name', { position: [index * step - 8, 0], side: 'below', size: 14, yields: true }))
    const wide = placerOf()(chart(4, 4)).texts
    expect(wide.map(({ size }) => size)).toEqual([14, 14, 14, 14])
    const close = placerOf()(chart(4, 3)).texts
    expect(close).toHaveLength(4)
    expect(close[0].size).toBeLessThan(14)
    const crowded = placerOf()(chart(16, 1)).texts
    expect(crowded.length).toBeLessThan(16)
    expect(crowded[0].size).toBeCloseTo(9, 9)
    for (const texts of [close, crowded]) texts.slice(1).forEach(({ box }, index) => expect(box.min[0]).toBeGreaterThanOrEqual(texts[index].box.max[0]))
  })

  it('leave out what is too small to read, and what is not in the window', () => {
    expect(placerOf()([words('tiny', { position: [0, 0], size: 0.05, units: true })]).texts).toEqual([])
    expect(placerOf()([words('away', { position: [100, 0], side: 'right' })]).texts).toEqual([])
  })
})

describe('the places of texts in space', () => {
  it('are beside the picture of their point, with the way to them for the graphics card', () => {
    const [text] = placerOf(solid)([words('four', { position: [0, 0, 0], side: 'above right', distance: 10 })]).texts
    const part = 10 * Math.SQRT1_2
    near(text.middle, [200 + 11 + part, 150 - 5.2 - part])
    near(text.offset!, [11 + part, 5.2 + part])
    expect(text.inSpace).toEqual({ anchor: [0, 0, 0], isScaled: false })
  })

  it('lie in a plane as large as anywhere else at that distance', () => {
    const plane: Vec3[] = [[1, 0, 0], [0, 0, 1]]
    const [text] = placerOf(solid)([words('four', { position: [0, 0, 0], side: 'center', plane })]).texts
    const { right, up } = text.inSpace!.plane!
    // Seen from the front it is the same as one that turns to the viewer
    expect(text.box.max[0] - text.box.min[0]).toBeCloseTo(22, 3)
    expect(text.box.max[1] - text.box.min[1]).toBeCloseTo(10.4, 3)
    expect([right[1], right[2], up[0], up[1]]).toEqual([0, 0, 0, 0].map(() => expect.closeTo(0, 9)))
    // From its edge there is nothing to see
    const [flatOnFloor] = placerOf(solid)([words('four', { position: [0, 0, 0], side: 'center', plane: [[1, 0, 0], [0, 1, 0]] })]).texts
    expect(flatOnFloor.box.max[1] - flatOnFloor.box.min[1]).toBeLessThan(1)
  })
})
