import { describe, expect, it } from 'vitest'
import { createFilm, pictureAt, type FilmData } from '../../../src/core/board/film'
import type { CurveObject, PointsObject, Scene, SceneObject, SceneObjectOf } from '../../../src/core/board/scene'
import { isTimeline, type State, type Timeline } from '../../../src/core/board/timeline'
import { sampleGraph } from '../../../src/core/math/curve'
import { firstPart, linesOf } from '../../../src/core/math/lines'
import { polygonShape, type FormulaOutline } from '../../../src/core/text/outline'
import { STAYS, turned } from '../../../src/core/math/place'

const vector = (start: [number, number], end: [number, number], color = '#3b82f6'): SceneObject => ({ type: 'vector', start, end, color })
const film = (scene: Scene, tracks: State[][], length = 2, steps = [{ from: 0, to: length }]): FilmData => {
  const timeline: Timeline = { length, steps, tracks }
  expect(isTimeline(timeline, scene)).toBe(true)
  return { scene, timeline }
}
const graph = (f: (x: number) => number, color = '#3b82f6', height = 1000): CurveObject => {
  // As the sandbox does it for a curve that changes: a screen that is very high
  const { parts } = sampleGraph(x => x.map(f), { range: [-5, 5], toScreen: { origin: [600, 0], basis: [[60, 0], [0, -60]] }, visible: { min: [0, -600 * height], max: [1200, 600 * height] } })
  return { type: 'curve', source: 'plot', color, ...linesOf(parts, 2) }
}
const only = <T extends SceneObject['type']>(scene: Scene, type: T) => scene.filter((one): one is SceneObjectOf<T> => one.type === type)

describe('the picture of a moment', () => {
  it('has a vector on a straight line between two places, exact at both ends', () => {
    const one = film([vector([0, 0], [2, 1]), vector([0, 0], [1, 3])], [[{ at: 0, object: 0 }, { at: 2, object: 1, way: { from: 0, ease: 'linear' } }]])
    expect(pictureAt(one, 0)).toEqual([one.scene[0]])
    expect(pictureAt(one, 1)[0]).toMatchObject({ start: [0, 0], end: [1.5, 2] })
    expect(pictureAt(one, 2)).toEqual([{ ...one.scene[1], isPlayed: true }])
  })

  it('is smooth at both ends of a change, and exactly in the middle at half of its time', () => {
    const move = (ease: 'smooth' | 'slow start' | 'slow end') => film([vector([0, 0], [0, 0]), vector([0, 0], [1, 0])], [[{ at: 0, object: 0 }, { at: 2, object: 1, way: { from: 0, ease } }]])
    const x = (ease: 'smooth' | 'slow start' | 'slow end', time: number) => only(pictureAt(move(ease), time), 'vector')[0].end[0]
    expect([0.5, 1, 1.5].map(time => x('smooth', time))).toEqual([0.15625, 0.5, 0.84375])
    expect(x('slow start', 1)).toBe(0.25)
    expect(x('slow end', 1)).toBe(0.75)
  })

  it('has never two texts in one corner while one becomes the other, because they would stand below each other', () => {
    const [a, b]: SceneObject[] = [{ type: 'text', text: 'a', corner: 'top left' }, { type: 'text', text: 'b', corner: 'top left', opacity: 0.5 }]
    const one = film([a, b], [[{ at: 0, object: 0 }, { at: 2, object: 1, way: { from: 0, ease: 'linear' } }]])
    const shown = [0, 0.5, 1, 1.5, 2].map(time => only(pictureAt(one, time), 'text').map(({ text, opacity = 1 }) => [text, opacity]))
    expect(shown).toEqual([[['a', 1]], [['a', 0.5]], [], [['b', 0.25]], [['b', 0.5]]])
  })

  it('has one formula in a corner all the time, which turns into the other one', () => {
    const [a, b]: SceneObject[] = [{ type: 'formula', formula: 'a', corner: 'top left' }, { type: 'formula', formula: 'b', corner: 'top left', color: '#ff0000' }]
    const one = film([a, b], [[{ at: 0, object: 0 }, { at: 2, object: 1, way: { from: 0, ease: 'linear' } }]])
    expect(pictureAt(one, 0.5)).toMatchObject([{ corner: 'top left', formula: 'a', into: { from: { formula: 'a' }, to: { formula: 'b' }, part: 0.25 } }])
    expect(pictureAt(one, 1.5)).toMatchObject([{ corner: 'top left', formula: 'b', into: { part: 0.75 } }])
  })

  it('turns along a circle, so the length stays', () => {
    const place = turned(Math.PI / 2, [0, 0, 1], [1, 0, 0])
    const one = film([vector([1, 0], [3, 0])], [[{ at: 0, object: 0 }, { at: 2, object: 0, place, way: { from: 0, ease: 'linear', turn: { angle: Math.PI / 2, axis: [0, 0, 1], center: [1, 0, 0], by: [0, 0, 0] } } }]])
    for (let time = 0; time <= 2; time += 0.125) {
      const [{ start, end }] = only(pictureAt(one, time), 'vector')
      const angle = (time / 2) * (Math.PI / 2)
      expect(start[0]).toBeCloseTo(1, 12)
      expect(end[0]).toBeCloseTo(1 + 2 * Math.cos(angle), 12)
      expect(end[1]).toBeCloseTo(2 * Math.sin(angle), 12)
    }
  })

  it('goes a whole turn, although the first and the last place are the same', () => {
    const one = film([vector([0, 0], [1, 0])], [[{ at: 0, object: 0 }, { at: 2, object: 0, place: STAYS, way: { from: 0, ease: 'linear', turn: { angle: 2 * Math.PI, axis: [0, 0, 1], center: [0, 0, 0], by: [4, 0, 0] } } }]])
    // The last place says that it does not move, and the way gets there anyway
    expect(only(pictureAt(one, 1), 'vector')[0].end[0] - only(pictureAt(one, 1), 'vector')[0].start[0]).toBeCloseTo(-1, 12)
  })

  it('has no grey between two strong colours', () => {
    const one = film([vector([0, 0], [1, 0], '#0000ff'), vector([0, 0], [1, 0], '#ffff00')], [[{ at: 0, object: 0 }, { at: 2, object: 1, way: { from: 0, ease: 'linear' } }]])
    for (let time = 0; time <= 2; time += 0.1) {
      const { color } = only(pictureAt(one, time), 'vector')[0]
      const parts = [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16))
      expect(Math.max(...parts) - Math.min(...parts), color).toBeGreaterThan(120)
    }
  })

  it('shows something only while it exists', () => {
    const one = film([vector([0, 0], [1, 0]), vector([0, 0], [0, 1])], [[{ at: 0.5, object: 1, opacity: 0 }, { at: 1.5, object: 1, way: { from: 0.5, ease: 'linear' } }]])
    expect(pictureAt(one, 0.2)).toEqual([one.scene[0]])
    expect(only(pictureAt(one, 1), 'vector')[1].color).toBe('#3b82f680')
    expect(pictureAt(one, 2)[1]).toBe(one.scene[1])
  })

  it('gives the same objects while nothing changes, so nothing has to be drawn again', () => {
    const one = film([vector([0, 0], [1, 0]), vector([0, 0], [0, 1])], [[{ at: 0, object: 1 }, { at: 1, object: 1, color: '#ff0000', way: { from: 0.5, ease: 'linear' } }]])
    pictureAt(one, 1.2).forEach((object, index) => expect(object).toBe(pictureAt(one, 1.9)[index]))
    expect(pictureAt(one, 0.1)[0]).toBe(one.scene[0])
  })

  it('is the same forwards, backwards and after a jump, at 100 moments', () => {
    const scene: Scene = [
      vector([0, 0], [2, 1]), vector([0, 0], [1, 3], '#ef4444'), graph(Math.tan), graph(Math.sin, '#22c55e'),
      { type: 'points', dimension: 2, size: 7, color: '#3b82f6', points: Float64Array.from([1, 2, 3, 4]) },
      { type: 'text', text: 'a', position: [1, 1] }, { type: 'text', text: 'b', position: [2, 2], color: '#ef4444' },
    ]
    const tracks: State[][] = [
      [{ at: 0, object: 0 }, { at: 2, object: 1, way: { from: 0, ease: 'smooth' } }, { at: 5, object: 1, opacity: 0, way: { from: 4, ease: 'slow end' } }],
      [{ at: 0, object: 2 }, { at: 4, object: 3, way: { from: 1, ease: 'smooth' } }],
      [{ at: 1, object: 4, opacity: 0 }, { at: 3, object: 4, color: '#ff0000', place: turned(2, [0, 0, 1], [1, 2, 0]), way: { from: 2, ease: 'slow start', turn: { angle: 2, axis: [0, 0, 1], center: [1, 2, 0], by: [0, 0, 0] } } }],
      [{ at: 0, object: 5 }, { at: 6, object: 6, way: { from: 0.5, ease: 'linear' } }],
    ]
    const make = () => film(scene, tracks, 6)
    let seed = 7
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const times = Array.from({ length: 100 }, () => 6 * random())
    const forwards = [...times].sort((a, b) => a - b)
    const show = (order: readonly number[]) => {
      const one = make()
      return new Map(order.map(time => [time, pictureAt(one, time)]))
    }
    const [first, back, jumps] = [show(forwards), show([...forwards].reverse()), show(times)]
    for (const time of times) {
      expect(back.get(time)).toEqual(first.get(time))
      expect(jumps.get(time)).toEqual(first.get(time))
    }
  })
})

describe('a curve that changes', () => {
  const poles = [-1.5, -0.5, 0.5, 1.5].map(part => part * Math.PI)
  const linesAcross = ({ points, ends }: { points: Float64Array; ends: Uint32Array }, places: readonly number[]) => {
    const isEnd = new Set(ends)
    let count = 0
    for (let index = 1; index < points.length / 2; index++) {
      if (!isEnd.has(index) && places.some(pole => points[2 * index - 2] < pole - 1e-9 && points[2 * index] > pole + 1e-9)) count++
    }
    return count
  }

  it.each([['tan(x) into sin(x)', Math.tan, Math.sin], ['sin(x) into tan(x)', Math.sin, Math.tan]])('has no line across a pole at any of 50 moments: %s', (_, from, to) => {
    const one = film([graph(from), graph(to)], [[{ at: 0, object: 0 }, { at: 2, object: 1, way: { from: 0, ease: 'linear' } }]])
    for (let step = 1; step < 50; step++) {
      const part = step / 50
      const curves = only(pictureAt(one, 2 * part), 'curve')
      expect(curves).toHaveLength(1)
      expect(curves[0].ends).toHaveLength(5)
      expect(linesAcross(curves[0], poles)).toBe(0)
      // And it is what it should be: the numbers between both functions
      const { points } = curves[0]
      for (let index = 0; index < points.length; index += 2) {
        const [x, y] = [points[index], points[index + 1]]
        if (Math.abs(y) < 5) expect(Math.abs(y - ((1 - part) * from(x) + part * to(x)))).toBeLessThan(0.03)
      }
    }
  })

  it('moves a pole instead of drawing two of them', () => {
    const one = film([graph(x => 1 / x), graph(x => 1 / (x - 1))], [[{ at: 0, object: 0 }, { at: 2, object: 1, way: { from: 0, ease: 'linear' } }]])
    const [curve] = only(pictureAt(one, 1), 'curve')
    expect(curve.ends).toHaveLength(2)
    expect(curve.points[2 * curve.ends[0] - 2]).toBeCloseTo(0.5, 2)
    expect(curve.points[2 * curve.ends[0]]).toBeCloseTo(0.5, 2)
  })

  it('fades what only one of them has', () => {
    const one = film([graph(x => Math.sqrt(x * x - 1)), graph(() => 0)], [[{ at: 0, object: 0 }, { at: 2, object: 1, way: { from: 0, ease: 'linear' } }]])
    const curves = only(pictureAt(one, 1), 'curve')
    expect(curves).toHaveLength(2)
    expect(curves[1].color).toBe('#3b82f680')
    expect([curves[1].points[0], curves[1].points.at(-2)]).toEqual([expect.closeTo(-1, 6), expect.closeTo(1, 6)])
  })

  const circle = (count: number, start: number, radius = 1): CurveObject => ({
    type: 'curve', source: 'plot_parametric', color: '#3b82f6',
    ...linesOf([Array.from({ length: count + 1 }, (_, index): [number, number] => [radius * Math.cos(start + 2 * Math.PI * index / count), radius * Math.sin(start + 2 * Math.PI * index / count)])], 2),
  })

  it('lets a closed curve grow without turning, wherever its points begin', () => {
    const one = film([circle(100, 0), circle(160, 1, 3)], [[{ at: 0, object: 0 }, { at: 2, object: 1, way: { from: 0, ease: 'linear' } }]])
    const { points } = only(pictureAt(one, 1), 'curve')[0]
    for (let index = 0; index < points.length; index += 2) expect(Math.hypot(points[index], points[index + 1])).toBeCloseTo(2, 2)
  })

  it('divides one line among several', () => {
    const line = (from: number, to: number): [number, number][] => [[0, from], [0, to]]
    const lines = (parts: [number, number][][]): CurveObject => ({ type: 'curve', source: 'drawn', color: '#3b82f6', ...linesOf(parts, 2) })
    const one = film([lines([line(0, 3)]), lines([line(0, 1), line(5, 7)])], [[{ at: 0, object: 0 }, { at: 2, object: 1, way: { from: 0, ease: 'linear' } }]])
    const { points, ends } = only(pictureAt(one, 1), 'curve')[0]
    expect([...ends]).toEqual([2, 4])
    expect([...points].filter((_, index) => index % 2 === 1)).toEqual([0, 1, 3, 5])
  })
})

describe('things of other kinds', () => {
  const step = (a: SceneObject, b: SceneObject, isCut = false) => pictureAt(film([a, b], [[{ at: 0, object: 0 }, { at: 2, object: 1, way: { from: 0, ease: 'linear', ...(isCut && { isCut }) } }]]), 1)

  it('lets points come out of others when there are more of them', () => {
    const points = (values: number[]): PointsObject => ({ type: 'points', dimension: 2, size: 6, color: '#3b82f6', points: Float64Array.from(values) })
    expect([...only(step(points([0, 0]), points([2, 0, 0, 2])), 'points')[0].points]).toEqual([1, 0, 0, 1])
    // Of three points one has moved, and nobody disappears
    expect([...only(step(points([0, 9, 1, 4, 2, 2]), points([0, 9, 1, 4, 2, 6])), 'points')[0].points]).toEqual([0, 9, 1, 4, 2, 4])
  })

  it('leaves the points where they are that two lists share, and fades the others', () => {
    const points = (color: string, values: number[], colors?: number[]): PointsObject => ({ type: 'points', dimension: 2, size: 6, color, points: Float64Array.from(values), ...(colors && { colors: Uint8Array.from(colors) }) })
    const seen = (a: PointsObject, b: PointsObject) => only(step(a, b), 'points').map(({ color, points }) => [color, [...points]])
    // A list that grows, and one that gets shorter
    expect(seen(points('#3b82f6', [0, 9, 1, 4]), points('#3b82f6', [0, 9, 1, 4, 2, 2]))).toEqual([['#3b82f6', [0, 9, 1, 4]], ['#3b82f680', [2, 2]]])
    expect(seen(points('#3b82f6', [0, 9, 1, 4, 2, 2]), points('#3b82f6', [0, 9, 1, 4]))).toEqual([['#3b82f6', [0, 9, 1, 4]], ['#3b82f680', [2, 2]]])
    // A group from which one point goes while another comes, so all others get another number
    expect(seen(points('#3b82f6', [0, 1, 0, 2, 0, 3, 0, 4]), points('#3b82f6', [0, 2, 0, 3, 0, 4, 7, 7]))).toEqual([['#3b82f6', [0, 2, 0, 3, 0, 4]], ['#3b82f680', [0, 1]], ['#3b82f680', [7, 7]]])
    // Each point keeps its own colour
    const [shared] = only(step(points('#000000', [0, 1, 0, 2], [255, 0, 0, 255, 0, 255, 0, 255]), points('#000000', [0, 2, 0, 1, 5, 5], [0, 255, 0, 255, 255, 0, 0, 255, 9, 9, 9, 255])), 'points')
    expect([[...shared.points], [...shared.colors!]]).toEqual([[0, 1, 0, 2], [255, 0, 0, 255, 0, 255, 0, 255]])
  })

  it('has one text in a corner at every moment of a change()', () => {
    for (const time of [0.1, 0.9, 1, 1.9]) {
      const one = film([{ type: 'text', text: '1', corner: 'top left' }, { type: 'text', text: '2', corner: 'top left' }], [[{ at: 0, object: 0 }, { at: 2, object: 1, way: { from: 0, ease: 'linear', isCut: true } }]])
      expect(only(pictureAt(one, time), 'text')).toEqual([{ type: 'text', text: time < 1 ? '1' : '2', corner: 'top left' }])
    }
  })

  it('fades one text while another one comes', () => {
    const found = only(step({ type: 'text', text: 'a', position: [0, 0] }, { type: 'text', text: 'b', position: [2, 0] }), 'text')
    expect(found.map(({ text, position, opacity }) => [text, position, opacity])).toEqual([['a', [1, 0], 0.5], ['b', [1, 0], 0.5]])
  })

  it('changes the words at once in a change()', () => {
    const found = only(step({ type: 'text', text: '1', position: [0, 0] }, { type: 'text', text: '2', position: [2, 0] }, true), 'text')
    expect(found).toEqual([{ type: 'text', text: '2', position: [1, 0], size: 20 }])
  })

  it('moves the points of a surface when both have the same cells', () => {
    const mesh = (height: number): SceneObject => ({ type: 'mesh', source: 'plot_surface', grid: true, positions: Float64Array.from([0, 0, height, 1, 0, height, 0, 1, height]), normals: Float64Array.from([0, 0, 1, 0, 0, 1, 0, 0, 1]), triangles: Uint32Array.from([0, 1, 2]) })
    const [found] = only(step(mesh(0), mesh(2)), 'mesh')
    expect(found.positions[2]).toBe(1)
  })

  it('has only one side of points when the other one has none, also with an empty list of colours from a stranger', () => {
    const points = (count: number, colors?: Uint8Array): SceneObject => ({ type: 'points', dimension: 2, points: new Float64Array(2 * count), size: 7, color: '#ff0000', ...(colors && { colors }) })
    const one = film([points(10), points(0, new Uint8Array())], [[{ at: 0, object: 0 }, { at: 2, object: 1, way: { from: 0, ease: 'linear' } }]])
    expect([0.5, 1.5].map(time => only(pictureAt(one, time), 'points')[0].points.length / 2)).toEqual([10, 0])
  })

  it('lets a line appear from nothing, and disappear', () => {
    const lines = (...points: number[]): SceneObject => ({ type: 'curve', source: 'plot_implicit', dimension: 2, color: '#ff0000', points: Float64Array.from(points), ends: points.length > 0 ? Uint32Array.of(points.length / 2) : new Uint32Array() })
    const [full, empty] = [lines(0, 0, 1, 0, 1, 1), lines()]
    for (const scene of [[empty, full], [full, empty]]) {
      const one = film(scene, [[{ at: 0, object: 0 }, { at: 2, object: 1, way: { from: 0, ease: 'linear' } }]])
      expect(only(pictureAt(one, 1), 'curve')).toMatchObject([{ color: '#ff000080', points: Float64Array.of(0, 0, 1, 0, 1, 1) }])
    }
  })

  it('rests at its end, whatever the moment is', () => {
    const one = createFilm(film([vector([0, 0], [1, 0]), vector([0, 0], [3, 0])], [[{ at: 0, object: 0 }, { at: 1, object: 1, way: { from: 0, ease: 'linear' } }]]))
    const resting = one.resting()
    expect(resting.at(0)).toEqual(one.at(2))
    expect(resting.withScene([vector([0, 0], [1, 0]), vector([0, 0], [4, 0])]).at(0)).toMatchObject([{ end: [4, 0] }])
    expect(resting.awake!()).toBe(one)
  })

  it('leaves out nothing at the end', () => {
    const one = film([vector([0, 0], [1, 0]), { type: 'legend', title: '', entries: [], axes: ['a'] }], [[{ at: 0, object: 1 }, { at: 1, object: 1, opacity: 0, way: { from: 0, ease: 'smooth' } }]])
    expect(createFilm(one).at(2)).toEqual([one.scene[0]])
    expect(pictureAt(one, 0.2)).toHaveLength(2)
  })
})

describe('one outline that becomes another one', () => {
  const ways: State[][] = [[{ at: 0, object: 0 }, { at: 2, object: 1, way: { from: 0, ease: 'linear' } }]]
  const square: SceneObject = { type: 'area', color: '#ff000080', points: Float64Array.of(-1, -1, 1, -1, 1, 1, -1, 1), ends: Uint32Array.of(4) }
  const circle: SceneObject = { type: 'curve', source: 'drawn', color: '#0000ff', ...linesOf([Array.from({ length: 65 }, (_, index): [number, number] => [2 * Math.cos(index % 64 * Math.PI / 32), 2 * Math.sin(index % 64 * Math.PI / 32)])], 2) }

  it('goes from a filled square to the line of a circle, corner by corner', () => {
    const picture = pictureAt(film([square, circle], ways), 1)
    expect(picture.map(({ type }) => type)).toEqual(['area', 'curve'])
    // The colour of the area goes while the line comes
    expect(picture).toMatchObject([{ color: '#ff000040' }, { color: '#0000ff80' }])
    const { points } = only(picture, 'area')[0]
    const far = Array.from({ length: points.length / 2 }, (_, index) => Math.hypot(points[2 * index], points[2 * index + 1]))
    // In the middle between the square, which is 1 to 1.41 away, and the circle
    expect(Math.min(...far)).toBeGreaterThan(1.45)
    expect(Math.max(...far)).toBeCloseTo((2 + Math.SQRT2) / 2, 2)
  })

  it('takes the outline of a formula where the text stands, and fades without one', () => {
    // A letter that is a square as wide as the text is high, with its middle at the point
    const box = polygonShape([[0, -1], [1, -1], [1, 0], [0, 0]])
    const outline: FormulaOutline = { width: 1, ascent: 1, descent: 0, glyphs: [{ shape: box, scale: [1, 1], at: [0, 0], part: -1 }], letters: [], parts: [], meaning: ['math'] }
    const letter: SceneObject = { type: 'formula', formula: 'x', position: [3, 0], side: 'center', size: 100, color: '#00ff00' }
    const one = film([letter, square], ways)
    const toFrame = ([x, y]: [number, number]): [number, number] => [x / 50, -y / 50]
    const [area] = only(pictureAt(one, 1e-9, { outlines: { outlineOf: () => outline, toFrame } }), 'area')
    const xs = [...area.points].filter((_, index) => index % 2 === 0)
    // 100 pixels are two units
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([expect.closeTo(2, 6), expect.closeTo(4, 6)])
    expect(pictureAt(one, 1).map(({ type }) => type)).toEqual(['formula', 'area'])
  })
})

describe('the first part of a line', () => {
  it('counts the length, and for the graph of a function only the way to the right', () => {
    const angle = linesOf([[[0, 0], [0, 3], [1, 3]]], 2)
    expect([...firstPart(angle, 0.5)!.points]).toEqual([0, 0, 0, 2])
    expect([...firstPart(angle, 0.875)!.points]).toEqual([0, 0, 0, 3, 0.5, 3])
    // Two pieces with a break between them
    const graphOf = linesOf([[[0, 0], [1, 1000]], [[1, -1000], [2, 0]]], 2)
    expect(firstPart(graphOf, 0.5)).toMatchObject({ points: Float64Array.of(0, 0, 1, 1000), ends: Uint32Array.of(2) })
    expect(firstPart(graphOf, 0.75)).toMatchObject({ points: Float64Array.of(0, 0, 1, 1000, 1, -1000, 1.5, -500), ends: Uint32Array.of(2, 4) })
    expect(firstPart(graphOf, 1)).toEqual(graphOf)
  })
})
