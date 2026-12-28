import { describe, expect, it } from 'vitest'
import { layoutOf, layoutOfMaximized } from '../../src/core/board/layout'
import type { Scene, WordsObject } from '../../src/core/board/scene'
import type { Vec2, Vec3 } from '../../src/core/math/vec'
import { drawText, TextPlacer, type PlaceOrder } from '../../src/render2d/texts'
import { SvgContext } from '../../src/export/svg'
import { areNear } from '../../src/core/text/place'
import { screenSpace } from '../../src/render3d/screen'
import { frame } from '../core/board/helpers'

/** A frame that fills 400 × 300 pixels, with zero in the middle and 20 pixels for a unit, so everything is at 40%. In jsdom a letter is 0.55 of the size wide. */
const SIZE = { width: 400, height: 300 }
const words = (text: string, more: Partial<WordsObject>): WordsObject => ({ type: 'text', text, size: 10, fixed: true, ...more })

const flat = frame('flat')
const solid = frame('solid', null, { mode: '3d', camera: { position: [0, -10, 0], target: [0, 0, 0] } })

function placerOf(which = flat) {
  const layout = layoutOfMaximized([which], which.id, { x: 0, y: 0, zoom: 20 }, SIZE)
  const [placed] = layout.frames
  const placer = new TextPlacer()
  return (scene: Scene, more: Partial<PlaceOrder> = {}) => placer.place({
    layout, spaces: which.mode === '3d' ? [screenSpace(placed, [which], 'z', 1)] : [], scenes: { [which.id]: scene }, colours: { warning: '#000000', text: '#000000' },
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
    expect(placerOf()([words('tiny', { position: [0, 0], size: 2, fixed: undefined })]).texts).toEqual([])
    expect(placerOf()([words('away', { position: [100, 0], side: 'right' })]).texts).toEqual([])
  })
})

describe('the size of texts', () => {
  const UNIT = 50
  /** A text in a frame of the board, at these zooms of the board and of the frame. */
  const textIn = (boardZoom: number, frameZoom: number, more: Partial<WordsObject>) => {
    const one = frame('one', null, { bounds: { x: -4, y: -3, width: 8, height: 6 }, view: { x: 0, y: 0, zoom: frameZoom } })
    const layout = layoutOf([one], { x: 0, y: 0, zoom: boardZoom }, { width: 2000, height: 1500 })
    const scene = [words('four', { fixed: undefined, size: 20, ...more })]
    return new TextPlacer().place({ layout, spaces: [], scenes: { one: scene }, colours: { warning: '#000000', text: '#000000' }, widthOf: text => 6 * text.length, isStill: true }).get(layout.frames[0])!.texts[0]
  }

  it('is a part of the drawing at a point: it grows with the board and with the frame', () => {
    const at: Partial<WordsObject> = { position: [1, 1], side: 'right', distance: 10 }
    expect(textIn(UNIT, 1, at).size).toBeCloseTo(20, 9)
    for (const [boardZoom, frameZoom, times] of [[2 * UNIT, 1, 2], [UNIT, 3, 3], [UNIT / 2, 0.5, 0.25]]) {
      const { size, middle, box } = textIn(boardZoom, frameZoom, at)
      expect(size).toBeCloseTo(20 * times, 9)
      // Everything stays where it is in the drawing: the point is one unit from the middle
      const point = [1000 + boardZoom * frameZoom, 750 - boardZoom * frameZoom]
      near(middle, [point[0] + times * (22 + 10), point[1]])
      expect(box.max[0] - box.min[0]).toBeCloseTo(44 * times, 9)
    }
  })

  it('is a part of the frame in a corner: it grows with the board only', () => {
    const at = { corner: 'top left' } as const
    expect([[UNIT, 1], [2 * UNIT, 1], [UNIT, 3]].map(([board, own]) => textIn(board, own, at).size)).toEqual([20, 40, 20])
  })

  describe('when a part of the frame is outside of the window', () => {
    const WINDOW = { width: 400, height: 300 }
    /** The frame is 8 units wide and 6 high, and its top left corner is at zero. */
    const placeIn = (view: { x: number; y: number; zoom: number }, scene: Scene, growsLabels = false) => {
      const one = frame('one', null, { origin: [4, -3, 0], bounds: { x: 0, y: -6, width: 8, height: 6 } })
      const layout = layoutOf([one], view, WINDOW)
      const placer = new TextPlacer()
      const found = placer.place({ layout, spaces: [], scenes: { one: scene }, colours: { warning: '#000000', text: '#000000' }, widthOf: text => 6 * text.length, isStill: true, growsLabels })
      return { around: layout.frames[0].box, ...found.get(layout.frames[0])! }
    }
    const inCorner = words('four', { corner: 'top left', size: 20, fixed: undefined, background: true })

    it('leaves the window together with its corner', () => {
      // At 100% the corner is 60 pixels left of the window, and the text is 64 wide and 10 away from it
      const { around, texts: [text] } = placeIn({ x: 5.2, y: -1, zoom: UNIT }, [inCorner])
      expect(around.min[0]).toBeCloseTo(-60, 9)
      near(text.box.min, [-50, around.min[1] + 10])
      expect(placeIn({ x: 7, y: -3, zoom: UNIT }, [inCorner]).texts).toEqual([])
    })

    it('has the same place and part of the frame in every zoom, also in a very large one', () => {
      for (const times of [0.5, 3, 30, 1000]) {
        const zoom = times * UNIT
        const { around, texts: [text] } = placeIn({ x: 0.4, y: -0.4, zoom }, [inCorner])
        const [left, top] = text.box.min.map((value, axis) => (value - around.min[axis]) / times)
        near([left, top], [10, 10])
        expect((text.box.max[0] - text.box.min[0]) / times).toBeCloseTo(64, 6)
      }
    })

    it('fits into the frame with its background', () => {
      const long = words('w'.repeat(80), { corner: 'top left', size: 20, fixed: undefined, background: true })
      const { around, texts: [text] } = placeIn({ x: 0, y: 0, zoom: UNIT }, [long])
      expect(text.box.max[0]).toBeLessThanOrEqual(around.max[0] - 10 + 1e-6)
    })

    it('stays in view when its size does, and keeps away from what belongs to the frame', () => {
      const fixed = words('stays', { corner: 'top left', size: 20 })
      const [own, stays] = placeIn({ x: 5.2, y: -2, zoom: UNIT }, [fixed, inCorner]).texts
      expect([own.object, stays.object]).toEqual([inCorner, fixed])
      expect(stays.box.min[0]).toBeGreaterThanOrEqual(10)
      expect(areNear(own.box, stays.box)).toBe(false)
      near(placeIn({ x: 6, y: -3, zoom: 2 * UNIT }, [fixed]).texts[0].box.min, [10, 10])
    })

    it('has its legend and the names of its axes in view, unless they grow with it', () => {
      const scene: Scene = [
        { type: 'legend', title: '', entries: [{ text: 'a', color: '#ff0000', sign: 'circle' }] },
        { type: 'legend', title: '', entries: [], axes: ['x', 'y'] },
      ]
      const view = { x: 4, y: -3, zoom: 2 * UNIT }
      const seen = placeIn(view, scene)
      expect(seen.names).toHaveLength(2)
      expect(seen.legends).toHaveLength(1)
      expect(seen.legends[0].box.max[0]).toBeLessThanOrEqual(WINDOW.width)
      for (const { x, width } of seen.names) expect(x >= 0 && x + width <= WINDOW.width).toBe(true)
      const grown = placeIn(view, scene, true)
      expect(grown.legends[0].box.max[0]).toBeCloseTo(grown.around.max[0] - 20, 9)
      expect(grown.names[0].x).toBeGreaterThan(WINDOW.width)
    })
  })

  it('stays the same on the screen when the code says so', () => {
    const places: Partial<WordsObject>[] = [{ position: [0, 0] }, { corner: 'top left' }]
    for (const place of places) {
      expect([[UNIT, 1], [2 * UNIT, 1], [UNIT, 3]].map(([board, own]) => textIn(board, own, { ...place, fixed: true }).size)).toEqual([20, 20, 20])
    }
  })

  it('does not depend on the base vectors, which say where things are', () => {
    const chart = frame('flat', null, { basis: [[0.001, 0, 0], [0, 5, 0], [0, 0, 1]] })
    expect(placerOf(chart)([words('year', { position: [0, 0], side: 'center', fixed: undefined })]).texts[0].size).toBeCloseTo(4, 9)
  })

  it('breaks lines at the same place in every zoom', () => {
    const lines = (boardZoom: number) => { const { block, size } = textIn(boardZoom, 1, { position: [0, 0], text: 'some words '.repeat(8), width: 150 }); return [block.descent, size / boardZoom] }
    expect(lines(3 * UNIT)).toEqual(lines(UNIT))
  })
})

describe('the size of texts in space', () => {
  const textFrom = (away: number, more: Partial<WordsObject> = {}, size = SIZE) => {
    const one = frame('solid', null, { mode: '3d', camera: { position: [0, -away, 0], target: [0, 0, 0] } })
    const layout = layoutOfMaximized([one], 'solid', { x: 0, y: 0, zoom: 20 }, size)
    const scene = [words('four', { position: [0, 0, 0], side: 'center', size: 25, fixed: undefined, ...more })]
    return new TextPlacer().place({
      layout, spaces: [screenSpace(layout.frames[0], [one], 'z', 1)], scenes: { solid: scene }, colours: { warning: '#000000', text: '#000000' }, widthOf: text => 6 * text.length, isStill: true,
    }).get(layout.frames[0])!.texts[0].size
  }

  it('is half a unit for 25, from everywhere', () => {
    // At this distance the picture is 2 * 10 * tan(22.5°) units high, and 300 pixels
    expect(textFrom(10)).toBeCloseTo((0.5 * 300) / (20 * Math.tan(Math.PI / 8)), 9)
    expect(textFrom(5) / textFrom(10)).toBeCloseTo(2, 9)
    expect(textFrom(10, {}, { width: 800, height: 600 }) / textFrom(10)).toBeCloseTo(2, 9)
    // What is farther away than another text is smaller
    expect(textFrom(10, { position: [0, 10, 0] }) / textFrom(10)).toBeCloseTo(0.5, 9)
  })

  it('stays the same on the screen when the code says so', () => {
    expect([5, 10, 40].map(away => textFrom(away, { fixed: true }))).toEqual([25, 25, 25])
  })

  it('is the same in a plane as for a text that turns to the viewer', () => {
    const plane: Vec3[] = [[1, 0, 0], [0, 0, 1]]
    expect(textFrom(10, { plane })).toBeCloseTo(textFrom(10), 9)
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
