import { describe, expect, it } from 'vitest'
import { newCoordinates, straightAxes, type ShownCoordinates } from '../../src/core/board/coordinates'
import { DEFAULT_CAMERA } from '../../src/core/board/create'
import type { GridObject } from '../../src/core/board/scene'
import { cameraFor, spaceOf } from '../../src/core/board/space'
import { apply } from '../../src/core/math/affine'
import type { Vec3 } from '../../src/core/math/vec'
import { roundRadius, spaceGridOf } from '../../src/render3d/bent'
import { spaceLabels } from '../../src/render3d/labels'
import { frame } from '../core/board/helpers'

const SIZE = { width: 640, height: 480 }
const spherical = newCoordinates('spherical', '3d')
const cylindrical = newCoordinates('cylindrical', '3d')

function labelsFor(coordinates: ShownCoordinates, drawn?: GridObject, basis: [Vec3, Vec3, Vec3] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], angles: 'pi' | 'degrees' = 'pi') {
  const root = frame('root', null, { mode: '3d', camera: DEFAULT_CAMERA, basis })
  const [space] = spaceOf([root], root)
  const view = cameraFor(DEFAULT_CAMERA, 'z', SIZE)
  const labels = spaceLabels(space, view, SIZE, { min: [0, 0], max: [640, 480] }, text => 7 * text.length, spaceGridOf(coordinates, drawn, angles), angles)
  const near = (text: string, axis: number, place: Vec3) => {
    const label = labels.find(one => one.text === text && one.axis === axis)
    const at = view.project(apply(space.toWorld, place))!
    return label && Math.hypot(label.x - at.x, label.y - at.y) < 14 + label.width
  }
  return { labels, near, textsOf: (axis: number) => labels.filter(one => one.axis === axis).map(({ text }) => text) }
}

describe('the numbers of round coordinates in space', () => {
  // The camera is 16 units away, so the angles stand at 5
  const RADIUS = 5

  it('stand at the places that they name', () => {
    expect(roundRadius(Math.hypot(12, 7, 8), 1)).toBe(RADIUS)
    const { near, textsOf } = labelsFor(spherical)
    expect(near('π/2', 1, [0, RADIUS, 0])).toBe(true)
    expect(near('π', 1, [-RADIUS, 0, 0])).toBe(true)
    // φ comes down from the z axis, over θ = 0
    expect(near('π/6', 2, [RADIUS / 2, 0, RADIUS * Math.sqrt(3) / 2])).toBe(true)
    expect(near('5π/6', 2, [RADIUS / 2, 0, -RADIUS * Math.sqrt(3) / 2])).toBe(true)
    expect(near('4', 0, [4, 0, 0])).toBe(true)
    expect(textsOf(0)).toContain('r')
    expect(textsOf(1)).toContain('θ')
    expect(textsOf(2)).toContain('φ')
    // r is not negative on its axis, and an angle is there once
    expect(textsOf(0).filter(text => /^[-−]/.test(text))).toEqual([])
    expect(new Set(textsOf(1)).size).toBe(textsOf(1).length)
  })

  it('follow the base vectors', () => {
    const { near } = labelsFor(cylindrical, undefined, [[1, 0, 0], [0.5, 1, 0], [0, 0, 1]])
    expect(near('π/2', 1, [0, RADIUS, 0])).toBe(true)
  })

  it('are in degrees when the user wants that', () => {
    const { near } = labelsFor(cylindrical, undefined, undefined, 'degrees')
    expect(near('90°', 1, [0, RADIUS, 0])).toBe(true)
  })

  it('have a height in cylindrical coordinates and none in spherical ones', () => {
    expect(labelsFor(cylindrical).textsOf(2)).toContain('z')
    expect(labelsFor(cylindrical).near('4', 2, [0, 0, 4])).toBe(true)
    expect(labelsFor(spherical).textsOf(2)).not.toContain('z')
  })
})

describe('the box of straight axes in space', () => {
  it('names each coordinate once, at its end', () => {
    const { labels, near } = labelsFor({ ...spherical, straight: straightAxes(spherical, '3d', null) })
    expect(labels.filter(({ text }) => text.includes('=')).map(({ text }) => text)).toEqual(['r = 5', 'θ = 2π', 'φ = π'])
    expect(near('φ = π', 2, [-4, -4, -4])).toBe(true)
  })

  it('is made once for all turns of the camera', () => {
    const straight = { ...spherical, straight: straightAxes(spherical, '3d', null) }
    expect(spaceGridOf(straight, undefined, 'pi')).toBe(spaceGridOf(straight, undefined, 'pi'))
    expect(spaceGridOf(straight, undefined, 'degrees')).not.toBe(spaceGridOf(straight, undefined, 'pi'))
  })
})

it('shows the grid of an own mapping as Python calculated it, and nothing before that', () => {
  const own = newCoordinates('own', '3d')
  const grid: GridObject = { type: 'grid', dimension: 3, points: Float64Array.of(0, 0, 0, 1, 1, 1), ends: Uint32Array.of(2), axes: Uint8Array.of(0), labels: [{ text: '1', at: [1, 1, 1], axis: 0 }] }
  expect(labelsFor(own, grid).near('u = 1', 0, [1, 1, 1])).toBe(true)
  expect(labelsFor(own).labels).toEqual([])
})
