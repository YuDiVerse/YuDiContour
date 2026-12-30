import { describe, expect, it } from 'vitest'
import { bendAt, cameraWith, cameraWithout, coordinatesAt, frameAt, glanceAt, placesOf, spaceAt, viewWith, viewWithout } from '../../../src/core/board/frameFilm'
import { layoutOf, layoutOfMaximized, placedFrame, placeFor } from '../../../src/core/board/layout'
import type { FrameTracks, LookState, SpaceState } from '../../../src/core/board/timeline'
import type { Frame } from '../../../src/core/board/schema'
import type { SceneObject } from '../../../src/core/board/scene'
import { placeInSpace, spaceOf } from '../../../src/core/board/space'
import { apply } from '../../../src/core/math/affine'
import { distance, length, type Vec2, type Vec3 } from '../../../src/core/math/vec'
import { frame } from './helpers'

const SIZE = { width: 800, height: 600 }
const still: Vec3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
const flat = ([a, b]: Vec2, [c, d]: Vec2): Vec3[] => [[a, b, 0], [c, d, 0], [0, 0, 1]]
const way = { from: 0, ease: 'smooth' } as const
const to = (basis: Vec3[], turn?: number): SpaceState[] => [{ at: 0, basis: still }, { at: 2, basis, way: { ...way, ...(turn !== undefined && { turn: { angle: turn, axis: [0, 0, 1] } }) } }]
const look = (change: Partial<LookState>): LookState[] => [{ at: 0, by: [0, 0, 0], zoom: 1, turn: 0, tilt: 0 }, { at: 2, by: [0, 0, 0], zoom: 1, turn: 0, tilt: 0, way, ...change }]
const near = (actual: readonly number[], expected: readonly number[], digits = 10) => expected.forEach((value, axis) => expect(actual[axis]).toBeCloseTo(value, digits))

describe('a matrix as a move of the space', () => {
  const own = frame('own', null, { origin: [3, 1, 0], basis: flat([2, 0], [0.5, 1]) as Frame['basis'], view: { x: 0, y: 0, zoom: 1.5 } })

  it('ends exactly where the frame with these base vectors is', () => {
    const board = { x: 0, y: 0, zoom: 40 }
    const plain = frame('plain', null, { origin: [3, 1, 0], view: { x: 0, y: 0, zoom: 1.5 } })
    const matrix = flat([2, 0], [0.5, 1])
    const moved = frameAt({ space: to(matrix) }, 2, plain, 'z')
    const [a, b] = [moved, own].map(one => placedFrame(layoutOf([one], board, SIZE), one.id)!.toScreen)
    expect(a).toEqual(b)
  })

  it('does the same in space', () => {
    const matrix: Vec3[] = [[0, 1, 0], [-1, 0, 1], [0, 0, 2]]
    const plain = frame('plain', null, { mode: '3d' })
    const [a, b] = [frameAt({ space: to(matrix) }, 2, plain, 'z'), { ...plain, basis: matrix as Frame['basis'] }].map(one => spaceOf([one], one)[0].toWorld)
    expect(a).toEqual(b)
    expect(a.basis).toEqual(matrix)
  })

  it('starts where the frame is, and is there again when it plays backwards', () => {
    const track = to(flat([0, 1], [-1, 0]), Math.PI / 2)
    const there = [0, 0.5, 1, 1.5, 2].map(time => spaceAt(track, time))
    expect(there[0].basis).toEqual(still)
    expect([2, 1.5, 1, 0.5, 0].map(time => spaceAt(track, time)).reverse()).toEqual(there)
  })

  it('is a turn all the way when it is one, so nothing shrinks', () => {
    const half = spaceAt(to(flat([-1, 0], [0, -1]), Math.PI), 1).basis
    near(half[0], [0, 1, 0])
    near(half[1], [-1, 0, 0])
    for (let time = 0; time <= 2; time += 0.1) {
      const [i, j] = spaceAt(to(flat([-1, 0], [0, -1]), Math.PI), time).basis
      near([length(i), length(j), i[0] * j[0] + i[1] * j[1], i[0] * j[1] - i[1] * j[0]], [1, 1, 0, 1])
    }
  })

  it('goes straight without a turn, so an eigenvector stays on its line', () => {
    // (1, 1) is an eigenvector for 3, and (1, -1) one for 1
    for (let time = 0; time <= 2; time += 0.25) {
      const [i, j] = spaceAt(to(flat([2, 1], [1, 2])), time).basis
      expect(i[0] + j[0]).toBeCloseTo(i[1] + j[1], 12)
      near([i[0] - j[0], i[1] - j[1]], [1, -1])
    }
  })

  it('leaves what is kept where it was, on the board and when the frame fills it', () => {
    const kept: SceneObject = { type: 'vector', start: [0, 0], end: [1, 2], color: '#ff0000', isKept: true }
    const { isKept: _, ...other } = kept
    const moved = frameAt({ space: to(flat([0, 1], [-1, 0])) }, 2, own, 'z')
    for (const layoutIn of [(one: Frame) => layoutOf([one], { x: 0, y: 0, zoom: 40 }, SIZE), (one: Frame) => layoutOfMaximized([one], one.id, { x: 0, y: 0, zoom: 50 }, SIZE)]) {
      const [before, after] = [own, moved].map(one => placedFrame(layoutIn(one), 'own')!)
      expect(placeFor(after, kept)).toEqual(before.toScreen)
      // (1, 2) is (-2, 1) after the turn
      near(apply(placeFor(after, other), [1, 2]), apply(before.toScreen, [-2, 1]))
    }
    const deep = frameAt({ space: to(flat([0, 1], [-1, 0])) }, 2, frame('f', null, { mode: '3d' }), 'z')
    const [space] = spaceOf([deep], deep)
    near(apply(placeInSpace(space, kept), [1, 2, 0]), [1, 2, 0])
    near(apply(placeInSpace(space, other), [1, 2, 0]), [-2, 1, 0])
  })
})

describe('how one looks at a frame', () => {
  it('comes to a point and nearer to it, and the point goes straight to the middle', () => {
    const track = look({ by: [2, 1, 0], zoom: 4 })
    const start = { x: 0, y: 0, zoom: 1 }
    expect(viewWith(start, glanceAt(track, 2))).toEqual({ x: 2, y: 1, zoom: 4 })
    const away = Array.from({ length: 21 }, (_, step) => {
      const { x, y, zoom } = viewWith(start, glanceAt(track, step / 10))
      return [(2 - x) * zoom, (1 - y) * zoom]
    })
    // It never goes back, and never leaves its line
    away.forEach(([x, y], index) => {
      expect(y).toBeCloseTo(x / 2, 12)
      if (index > 0) expect(x).toBeLessThan(away[index - 1][0])
    })
  })

  it('zooms by the same factor in the same time', () => {
    const { zoom } = glanceAt(look({ zoom: 9 }), 1)
    expect(zoom).toBeCloseTo(3, 12)
  })

  it('knows what the user has behind it, so looking around works at every moment', () => {
    const glance = glanceAt(look({ by: [2, 1, 0], zoom: 4 }), 1.3)
    const view = { x: -3, y: 0.5, zoom: 1.2 }
    const back = viewWithout(viewWith(view, glance), glance)
    near([back.x, back.y, back.zoom], [view.x, view.y, view.zoom])
  })

  it('goes around in space with the same distance, to the right, and knows the way back', () => {
    const camera = { position: [10, 0, 0] as Vec3, target: [0, 0, 0] as Vec3 }
    const track = look({ turn: Math.PI / 2 })
    near(cameraWith(camera, still as Frame['basis'], glanceAt(track, 2), 'z').position, [0, 10, 0])
    for (let time = 0; time <= 2; time += 0.2) expect(distance(cameraWith(camera, still as Frame['basis'], glanceAt(track, time), 'z').position as Vec3, [0, 0, 0])).toBeCloseTo(10, 10)
    const glance = glanceAt(look({ by: [1, 2, 3], zoom: 2, turn: 1, tilt: 0.3 }), 1.7)
    const basis = [[0, 2, 0], [1, 0, 0], [0, 0, 1]] as Frame['basis']
    const mine = { position: [8, 3, 4] as Vec3, target: [1, 1, 0] as Vec3 }
    const back = cameraWithout(cameraWith(mine, basis, glance, 'z'), basis, glance, 'z')
    near([...back.position, ...back.target], [...mine.position, ...mine.target])
  })

  it('looks at a point in the coordinates of the frame, whatever its base vectors are', () => {
    const basis = [[0, 2, 0], [1, 0, 0], [0, 0, 1]] as Frame['basis']
    near(cameraWith({ position: [5, 5, 5], target: [0, 0, 0] }, basis, glanceAt(look({ by: [1, 3, 0] }), 2), 'z').target, [3, 2, 0])
  })
})

it('knows every place from which a curve is seen, so that it is drawn for all of them', () => {
  const tracks: FrameTracks = { look: look({ by: [2, 0, 0], zoom: 2 }) }
  const places = placesOf(tracks, [1, 0, 0])
  // At the end 3 is in the middle, where 1 was, and 4 is twice as far away from it
  const last = places.at(-1)!
  near([last.origin[0] + 3 * last.basis[0][0], last.origin[0] + 4 * last.basis[0][0]], [1, 3])
})

describe('axes that bend', () => {
  const bend = { states: [{ at: 0, bend: 0 }, { at: 2, bend: 1, way }, { at: 3, bend: 1 }, { at: 5, bend: 0, way: { ...way, from: 3 } }], straight: { shift: [1, 2], scale: [3, 4] } }

  it('are straight, on their way, and bent', () => {
    expect([0, 1, 2, 2.5, 4, 5].map(time => bendAt(bend.states, time))).toEqual([0, 0.5, 1, 1, 0.5, 0])
    expect(coordinatesAt(bend, 0, { type: 'polar' })).toEqual({ type: 'polar', straight: bend.straight })
    expect(coordinatesAt(bend, 1, { type: 'polar' })).toEqual({ type: 'polar', straight: bend.straight, bend: 0.5 })
    expect(coordinatesAt(bend, 2, { type: 'polar', straight: { shift: [0, 0], scale: [1, 1] } })).toEqual({ type: 'polar' })
  })
})
