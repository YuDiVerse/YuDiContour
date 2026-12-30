import { describe, expect, it } from 'vitest'
import { apply, compose, condition, isDegenerate, reverse, type Affine } from '../../../src/core/math/affine'
import { boardToScreen } from '../../../src/core/math/camera'
import { chainTransform, contentTransform, zoomAt, type Frame } from '../../../src/core/math/frames'
import { add, distance, length, subtract, type Vec, type Vec2, type Vec3 } from '../../../src/core/math/vec'
import reference from '../../fixtures/math-reference.json'
import { between, frameOf, identity, placement, randomVec, relativeError, seededRandom } from './helpers'

/** Skewed, rotated and scaled, but not flat: no base vector is nearly a combination of the others. */
function randomPlacement<V extends Vec>(random: () => number, dimension: number, worst = 100, sizes = 2): Affine<V> {
  for (;;) {
    const result: Affine<V> = {
      origin: randomVec(random, dimension, 10),
      basis: Array.from({ length: dimension }, () => {
        const size = 10 ** between(random, -sizes, sizes)
        return randomVec<V>(random, dimension, 1).map(value => value * size) as V
      }),
    }
    if (condition(result) < worst) return result
  }
}

/**
 * A frame to put into others. Its distortion multiplies with that of the frames around it, so it is
 * smaller than for one placement alone: four frames that each shrink one direction 10,000 times leave
 * no digits of that direction in any number.
 */
const randomFrame = <V extends Vec>(random: () => number, dimension: number): Frame<V> => ({
  placement: randomPlacement<V>(random, dimension, 10, 0.5),
  view: { center: randomVec(random, dimension, 10), zoom: 10 ** between(random, -1, 1) },
})

describe('transforms', () => {
  it('gives back the coordinates that the old code got wrong in a skewed basis (M2)', () => {
    const frame = placement<Vec3>([1, -2, 3], [[1, 0, 0], [1, 1, 0], [0, 1, 1]])
    // By hand: 2·i + 3·j + 4·k + origin
    expect(apply(frame, [2, 3, 4])).toEqual([6, 5, 7])
    expect(distance(reverse(frame)!.point([6, 5, 7]), [2, 3, 4])).toBeLessThan(1e-14)
  })

  it('composes like the functions one after the other', () => {
    const random = seededRandom(1)
    for (let index = 0; index < 100; index++) {
      const dimension = 2 + (index % 2)
      const [outer, inner] = [randomPlacement(random, dimension), randomPlacement(random, dimension)]
      const p = randomVec(random, dimension, 10)
      expect(relativeError(apply(compose(outer, inner), p), apply(outer, apply(inner, p)))).toBeLessThan(1e-12)
    }
  })

  it('has the same condition number as NumPy', () => {
    for (const { basis, condition: expected } of reference.conditions) {
      const actual = condition(placement(basis[0].map(() => 0), basis))
      // Near 1e16 rounding decides, for NumPy as well
      if (expected < 1e8) expect(actual / expected).toBeCloseTo(1, 6)
      else expect(actual).toBeGreaterThan(1e7)
    }
  })

  it('refuses flat base vectors and accepts very long and very short ones', () => {
    const flat = [[[1, 2], [2, 4]], [[0, 0], [0, 1]], [[1, 1], [1, 1 + 1e-13]], [[NaN, 0], [0, 1]]]
    for (const basis of flat) {
      expect(isDegenerate(placement<Vec2>([0, 0], basis))).toBe(true)
      expect(reverse(placement<Vec2>([0, 0], basis))).toBeNull()
    }
    expect(isDegenerate(placement<Vec3>([0, 0, 0], [[1, 0, 0], [0, 1, 0], [1, 1, 0]]))).toBe(true)
    expect(condition(placement<Vec2>([0, 0], [[1e-9, 0], [0, 1e9]]))).toBe(1)
  })
})

describe('nested frames', () => {
  it.each([['2D', reference.chains2D], ['3D', reference.chains3D]])('puts points where NumPy puts them, in %s', (_, chains) => {
    for (const { frames, points, board } of chains) {
      const transform = chainTransform(frames.map(frameOf), identity<Vec>(points[0].length))
      points.forEach((p, index) => {
        expect(relativeError(apply(transform, p as Vec), board[index] as Vec)).toBeLessThan(1e-9)
      })
    }
  })

  it('comes back from the screen in a zoomed parent, where the old code gave [1, 8] for [1, 2] (M3)', () => {
    const parent: Frame<Vec2> = { placement: placement([0, 0], [[1, 0], [0, 1]]), view: { center: [1, -1], zoom: 2 } }
    const child: Frame<Vec2> = { placement: placement([3, 1], [[1, 0], [1, 1]]), view: { center: [0, 0], zoom: 1 } }
    // By hand: [1, 2] is [6, 3] around the child. The parent shows that at 2·([6, 3] - [1, -1]) = [10, 8]
    const transform = chainTransform([parent, child], identity<Vec2>(2))
    expect(apply(transform, [1, 2])).toEqual([10, 8])
    expect(reverse(transform)!.point([10, 8])).toEqual([1, 2])
  })

  it.each([2, 3])('comes back to a relative 1e-9 for random frames in %iD, up to four deep, with pan and zoom', dimension => {
    const random = seededRandom(2 + dimension)
    let worst = 0
    for (let index = 0; index < 2000; index++) {
      const frames = Array.from({ length: 1 + (index % 4) }, () => randomFrame<Vec>(random, dimension))
      const transform = chainTransform(frames, identity<Vec>(dimension))
      const p = randomVec(random, dimension, 10)
      worst = Math.max(worst, relativeError(reverse(transform)!.point(apply(transform, p)), p))
    }
    expect(worst).toBeLessThan(1e-9)
  })

  it('comes back from pixels to a relative 1e-9, with pan and zoom of the board too', () => {
    const random = seededRandom(5)
    let worst = 0
    for (let index = 0; index < 2000; index++) {
      const frames = Array.from({ length: 1 + (index % 4) }, () => randomFrame<Vec2>(random, 2))
      const view = { x: between(random, -50, 50), y: between(random, -50, 50), zoom: between(random, 5, 500) }
      const toScreen = chainTransform(frames, boardToScreen(view, { width: 1280, height: 800 }))
      const p = randomVec<Vec2>(random, 2, 10)
      worst = Math.max(worst, relativeError(reverse(toScreen)!.point(apply(toScreen, p)), p))
    }
    expect(worst).toBeLessThan(1e-9)
  })

  it('shows the centre of the view at the origin of the frame', () => {
    const random = seededRandom(6)
    const frame = randomFrame<Vec3>(random, 3)
    expect(distance(apply(contentTransform(frame), frame.view.center), frame.placement.origin)).toBeLessThan(1e-10)
  })

  it('shows what is inside a flat parent, because no reverse is needed', () => {
    const flat: Frame<Vec2> = { placement: placement([1, 1], [[1, 1], [2, 2]]), view: { center: [1, 0], zoom: 3 } }
    const child: Frame<Vec2> = { placement: placement([4, 0], [[1, 0], [0, 1]]), view: { center: [0, 0], zoom: 1 } }
    // [0, 1] of the child is [4, 1] of the parent, which is [3, 1] from the centre of its view.
    // 3·[1, 1] + 1·[2, 2] is [5, 5], three times larger, plus the origin
    expect(apply(chainTransform([flat, child], identity<Vec2>(2)), [0, 1])).toEqual([16, 16])
  })

  it('keeps the point under the pointer when it zooms', () => {
    const random = seededRandom(7)
    for (let index = 0; index < 100; index++) {
      const frame = randomFrame<Vec2>(random, 2)
      const p = randomVec<Vec2>(random, 2, 10)
      const zoomed = { ...frame, view: zoomAt(frame.view, p, between(random, 0.1, 10)) }
      const [before, after] = [frame, zoomed].map(one => apply(contentTransform(one), p))
      expect(length(subtract(before, after)) / (length(before) + length(add(before, after)))).toBeLessThan(1e-11)
    }
  })
})
