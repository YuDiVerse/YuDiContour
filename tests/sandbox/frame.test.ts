import { beforeAll, describe, expect, it } from 'vitest'
import { axesOf } from '../../bench/cases'
import type { Session } from '../../sandbox/session'
import type { ShownCoordinates } from '../../src/core/board/coordinates'
import { createFilm, type Film } from '../../src/core/board/film'
import { spaceAt } from '../../src/core/board/frameFilm'
import type { SceneObject, SceneObjectOf } from '../../src/core/board/scene'
import { isTimeline } from '../../src/core/board/timeline'
import type { Vec3 } from '../../src/core/math/vec'
import { startPython, VIEW_2D, VIEW_3D } from './python'
import { only } from './reading'

/** `space`, `view` and `camera`, with the real Python. */

let session: Session
beforeAll(async () => { ({ session } = await startPython()) }, 60_000)

const POLAR: ShownCoordinates = { type: 'polar' }
const run = (code: string, mode: '2d' | '3d' = '2d', coordinates?: ShownCoordinates, sliders = {}) => {
  const view = mode === '2d' ? VIEW_2D : VIEW_3D
  return session.run({ id: 1, frame: 'f', code, sliders, axes: axesOf(view), view, draft: false, center: mode === '2d' ? [0, 0] : [0, 0, 0], ...(coordinates && { coordinates }) })
}
function film(code: string, mode: '2d' | '3d' = '2d', coordinates?: ShownCoordinates): Film {
  const { error, scene, timeline, warnings } = run(code, mode, coordinates)
  expect({ error, warnings }).toEqual({ error: null, warnings: [] })
  expect(isTimeline(timeline, scene)).toBe(true)
  return createFilm({ scene, timeline: timeline! })
}
const errorOf = (code: string, mode: '2d' | '3d' = '2d', coordinates?: ShownCoordinates) => {
  const { error } = run(code, mode, coordinates)
  return error && `${error.line}: ${error.message.replace(/^\w+Error: |^\w+: /, '')}`
}
const at = <T extends SceneObject['type']>(one: Film, time: number, type: T): SceneObjectOf<T>[] => only(one.at(time), type)
const basisOf = ({ timeline }: Film, time: number) => spaceAt(timeline.frame!.space, time).basis
const near = (actual: readonly (readonly number[])[], expected: readonly (readonly number[])[]) =>
  expected.forEach((vector, index) => vector.forEach((value, axis) => expect(actual[index][axis]).toBeCloseTo(value, 10)))

describe('space', () => {
  it('goes to the columns of a matrix, and the objects keep their numbers', () => {
    const one = film('draw([2, 1])\nplay(space.to([[2, 1], [0, 3]]), time=2)')
    expect(basisOf(one, 2)).toEqual([[2, 0, 0], [1, 3, 0], [0, 0, 1]])
    expect(at(one, 1, 'vector')).toMatchObject([{ end: [2, 1] }])
  })

  it('turns when the matrix does, and goes straight along its eigenvectors when it has them', () => {
    near(basisOf(film('play(space.to([[0, -1], [1, 0]]), ease="linear")'), 0.5), [[Math.SQRT1_2, Math.SQRT1_2, 0], [-Math.SQRT1_2, Math.SQRT1_2, 0]])
    near(basisOf(film('play(space.to([[1, 1], [0, 1]]), ease="linear")'), 0.5), [[1, 0, 0], [0.5, 1, 0]])
    near(basisOf(film('play(space.to([[2, 1], [1, 2]]), ease="linear")'), 0.5), [[1.5, 0.5, 0], [0.5, 1.5, 0]])
    // Half a turn has two negative eigenvalues, and a mirror only one
    near(basisOf(film('play(space.to([[-1, 0], [0, -1]]), ease="linear")'), 0.5), [[0, 1, 0], [-1, 0, 0]])
    near(basisOf(film('play(space.to([[-1, 0], [0, 1]]), ease="linear")'), 0.5), [[0, 0, 0], [0, 1, 0]])
    near(basisOf(film('play(space.to([[0, -1], [1, 0]], straight=True), ease="linear")'), 0.5), [[0.5, 0.5, 0], [-0.5, 0.5, 0]])
  })

  it('does one matrix after another, and comes back', () => {
    const one = film('A = np.array([[1, 1], [0, 1]])\nB = np.array([[0, -1], [1, 0]])\nplay(space.apply(A))\nplay(space.apply(B))\nplay(space.reset())')
    // B @ A = [[0, -1], [1, 1]]
    near(basisOf(one, 2), [[0, 1, 0], [-1, 1, 0]])
    near(basisOf(one, 3), [[1, 0, 0], [0, 1, 0]])
  })

  it('goes on from a plane that has collapsed', () => {
    const one = film('play(space.to([[1, 1], [1, 1]]))\nplay(space.to([[0, -1], [1, 0]]))')
    near(basisOf(one, 2), [[0, 1, 0], [-1, 0, 0]])
  })

  it('turns around any axis in 3D', () => {
    // A third of a turn around (1, 1, 1) brings x to y, y to z and z to x
    const one = film('play(space.to([[0, 0, 1], [1, 0, 0], [0, 1, 0]]), ease="linear")', '3d')
    near(basisOf(one, 1), [[0, 1, 0], [0, 0, 1], [1, 0, 0]])
    for (const vector of basisOf(one, 0.5)) expect(Math.hypot(...vector as Vec3)).toBeCloseTo(1, 12)
  })

  it('leaves what is kept, and nothing else', () => {
    const one = film('v = draw([2, 1])\nw = draw([2, 1])\nspace.keep(v)\nplay(space.to([[2, 0], [0, 2]]))')
    expect(at(one, 0.5, 'vector').map(({ isKept }) => isKept ?? false)).toEqual([true, false])
    expect(errorOf('v = draw([2, 1])\nplay(space.to([[2, 0], [0, 2]]))\nspace.keep(v)')).toBe('3: space.keep() must come before the space moves')
  })

  it('draws a curve for every place from which it is seen', () => {
    const reach = (code: string) => Math.max(...at(film(code), 0, 'curve')[0].points.filter((_, index) => index % 2 === 0))
    const [{ visible: { max }, toScreen }] = [VIEW_2D.seen]
    const edge = (max[0] - toScreen.origin[0]) / toScreen.basis[0][0]
    expect(reach('plot("x/9", -500, 500)\nplay(space.to([[0.25, 0], [0, 0.25]]))')).toBeGreaterThan(4 * edge)
  })

  it('says what is wrong with a matrix', () => {
    expect(errorOf('space.to([1, 2])')).toMatch(/^1: space\.to\(\)/)
    expect(errorOf('play(space.to([[1e30, 0], [0, 1]]))')).toMatch(/^1: /)
  })
})

describe('view and camera', () => {
  it('looks at a point in the coordinates that the space has after the same play', () => {
    const middles = ['space.to([[2, 0], [0, 1]]), view.to([1, 0])', 'view.to([1, 0]), space.to([[2, 0], [0, 1]])'].map(both => film(`draw([1, 1])\nplay(${both})`).frame!.viewFrom(1, { x: 0, y: 0, zoom: 1 }))
    expect(middles).toEqual([{ x: 2, y: 0, zoom: 1 }, { x: 2, y: 0, zoom: 1 }])
  })

  it('bring a point to the middle and nearer', () => {
    const one = film('draw([2, 1])\nplay(view.to([2, 1], zoom=3))\nplay(view.zoom(2))\nplay(view.reset())')
    const view = { x: 0, y: 0, zoom: 1 }
    expect(one.frame!.viewFrom(1, view)).toEqual({ x: 2, y: 1, zoom: 3 })
    expect(one.frame!.viewFrom(2, view)).toEqual({ x: 2, y: 1, zoom: 6 })
    expect(one.frame!.viewFrom(3, view)).toEqual(view)
  })

  it('go together in one play when they are different changes', () => {
    const { timeline } = film('play(camera.to([1, 2, 3]), camera.turn(np.pi), camera.zoom(2))', '3d')
    expect(timeline.frame!.look!.at(-1)).toMatchObject({ by: [1, 2, 3], turn: Math.PI, zoom: 2 })
  })

  it('say which one a frame has', () => {
    expect(errorOf('play(camera.turn(1))')).toBe('1: camera.turn() needs a frame in 3D. In 2D there is a view, such as view.to([1, 2], zoom=2)')
    expect(errorOf('play(view.zoom(2))', '3d')).toBe('1: view.zoom() is for a frame in 2D. In 3D there is a camera, such as camera.to([1, 2, 0], zoom=2)')
  })
})

describe('the names space, view and camera', () => {
  it('belong to whoever does not use the ones of the animation', () => {
    expect(errorOf('space = np.linspace(0, 1, 5)\ndraw([space[0], 1])')).toBeNull()
    expect(errorOf('def f(view):\n    return view + 1\ndraw([f(1), 1])\nplay(view.zoom(2))')).toBeNull()
    expect(errorOf('draw([1, 1])\nplay(view.zoom(2))\nview = 3')).toBeNull()
  })

  it('cannot be hidden from code that needs them, and the message is at the line that would do it', () => {
    const message = (line: number, name: string, use: string) => `${line}: This line gives the name ${name} to something else, so ${name}.${use}() below it could not work. Choose another name here`
    expect(errorOf('draw([1, 1])\nspace = np.linspace(0, 1, 5)\nplay(space.to([[1, 0], [0, 1]]))')).toBe(message(2, 'space', 'to'))
    expect(errorOf('for view in range(3):\n    pass\nplay(view.zoom(2))')).toBe(message(1, 'view', 'zoom'))
    expect(errorOf('import math as camera\nplay(camera.turn(1))', '3d')).toBe(message(1, 'camera', 'turn'))
  })

  it('come back in the next run', () => {
    run('space = 3')
    expect(errorOf('play(space.to([[2, 0], [0, 1]]))')).toBeNull()
  })
})

describe('bending axes', () => {
  const CIRCLE = 'plot("2", 0, 2*np.pi)\nv = draw([2, 1])\nplay(space.bend(), time=2)'

  it('starts straight and ends as the coordinates are', () => {
    const one = film(CIRCLE, '2d', POLAR)
    const { straight } = one.timeline.frame!.bend!
    const [start, end] = [at(one, 0, 'vector')[0].end, at(one, 2, 'vector')[0].end]
    near([start], [[straight.shift[0] + 2 * straight.scale[0], straight.shift[1] + straight.scale[1]]])
    near([end], [[2 * Math.cos(1), 2 * Math.sin(1)]])
    const [circle] = at(one, 2, 'curve')
    for (let index = 0; index < circle.points.length; index += 2) expect(Math.hypot(circle.points[index], circle.points[index + 1])).toBeCloseTo(2, 9)
    // Straight at first: every point has the same distance from the axis
    const [line] = at(one, 0, 'curve')
    for (let index = 0; index < line.points.length; index += 2) expect(line.points[index]).toBeCloseTo(straight.shift[0] + 2 * straight.scale[0], 9)
  })

  it('has the same pictures on the way back, so it needs no more points', () => {
    const [there, back] = [CIRCLE, `${CIRCLE}\nplay(space.straighten(), time=2)`].map(code => film(code, '2d', POLAR))
    expect(back.scene.length).toBe(there.scene.length)
    near([at(back, 3, 'vector')[0].end], [at(back, 1, 'vector')[0].end])
    near([at(back, 4, 'vector')[0].end], [at(back, 0, 'vector')[0].end])
  })

  it('has room for a surface in space', () => {
    const one = film('plot_surface("3", 0, 2*np.pi, 0, np.pi)\nplay(space.bend(), time=5)\nplay(space.straighten(), time=5)', '3d', { type: 'spherical' })
    expect(at(one, 2.5, 'mesh')).toHaveLength(1)
  })

  it('draws what comes after it on the axes as they are then', () => {
    const one = film('draw([1, 1])\nplay(space.bend())\nplay(space.straighten())\nplot("2", 0, 2*np.pi)\nplot_implicit("r - 2", 0, 4, 0, 6)\nv = draw([2, 1])\nwait(1)', '2d', POLAR)
    const { straight } = one.timeline.frame!.bend!
    const place = straight.shift[0] + 2 * straight.scale[0]
    const curves = at(one, 3, 'curve')
    expect(curves).toHaveLength(2)
    for (const { points } of curves) for (let index = 0; index < points.length; index += 2) expect(points[index]).toBeCloseTo(place, 6)
    expect(at(one, 3, 'vector').at(-1)!.end[0]).toBeCloseTo(place, 9)
    // And they stay so when the user looks around
    const sampled = session.sample({ id: 2, frame: 'f', view: VIEW_2D, middle: [1, 0] })
    if (sampled.type !== 'sampled') throw new Error(sampled.type)
    for (const { object } of sampled.objects) if (object.type === 'curve') for (let index = 0; index < object.points.length; index += 2) expect(object.points[index]).toBeCloseTo(place, 6)
  })

  it('bends an implicit curve with the others', () => {
    const one = film('plot_implicit("r - 2", 0, 4, 0, 6)\nplay(space.bend())', '2d', POLAR)
    const [circle] = at(one, 1, 'curve')
    for (let index = 0; index < circle.points.length; index += 2) expect(Math.hypot(circle.points[index], circle.points[index + 1])).toBeCloseTo(2, 2)
    expect(at(one, 0.5, 'curve')).toHaveLength(1)
  })

  it('lets something wait unseen until the axes have bent', () => {
    const one = film('draw([1, 1])\nplay(space.bend())\nplay(fade_in(draw([2, 0])))', '2d', POLAR)
    expect([0, 0.5, 1, 2].map(time => at(one, time, 'vector').length)).toEqual([1, 1, 1, 2])
    near([at(one, 2, 'vector')[1].end], [[2, 0]])
  })

  it('goes with the view in one play, in either order', () => {
    const middles = ['play(space.bend(), view.to([2, 0]))', 'play(view.to([2, 0]), space.bend())'].map(play => {
      const one = film(`draw([1, 1])\n${play}`, '2d', POLAR)
      return one.frame!.viewFrom(1, { x: 0, y: 0, zoom: 1 })
    })
    expect(middles[0]).toEqual(middles[1])
    expect(middles[0].x).toBeCloseTo(2, 9)
  })

  it('has one grid at a time for an own mapping', () => {
    const one = film('draw([1, 1])\nplay(space.bend(), time=2)', '2d', { type: 'own', x: 'u + v/2', y: 'v', u: [-3, 3], v: [-3, 3] })
    for (const time of [0, 0.7, 1, 2]) expect(at(one, time, 'grid')).toHaveLength(1)
    near([at(one, 2, 'vector')[0].end], [[1.5, 1]])
  })

  it('says when there is nothing to bend, and what cannot happen meanwhile', () => {
    expect(errorOf('play(space.bend())')).toBe('1: space.bend() needs a frame with other coordinates, such as polar ones. You can choose them in its properties')
    expect(errorOf('v = draw([2, 1])\nplay(space.bend(), v.color("#ff0000"))', '2d', POLAR)).toBe('2: Nothing else can change while the axes bend. Write a play() for each')
  })
})
