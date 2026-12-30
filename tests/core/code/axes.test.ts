import { describe, expect, it } from 'vitest'
import { anglesOf, newCoordinates } from '../../../src/core/board/coordinates'
import type { DrawnObject } from '../../../src/core/board/scene'
import { axisNames, coordinateText } from '../../../src/core/code/axes'
import { describeObject } from '../../../src/core/code/describe'
import { readCall } from '../../../src/core/code/call'
import { textForForm, toPython } from '../../../src/core/code/formula'
import { fromPython } from '../../../src/core/code/fromPython'

const polar = { mode: '2d', coordinates: { type: 'polar' } } as const
const spherical = { mode: '3d', coordinates: { type: 'spherical' } } as const

describe('the names of the coordinates', () => {
  it('are those of the system, and a graph ends with its height', () => {
    expect(axisNames({ mode: '2d' })).toEqual({ shown: ['x', 'y'], code: ['x', 'y'], order: [0, 1] })
    expect(axisNames(polar)).toEqual({ shown: ['r', 'θ'], code: ['r', 'theta'], order: [1, 0] })
    expect(axisNames(spherical)).toEqual({ shown: ['r', 'θ', 'φ'], code: ['r', 'theta', 'phi'], order: [1, 2, 0] })
  })

  it.each([[Math.PI / 4, 'π/4'], [-Math.PI / 2, '−π/2'], [2 * Math.PI, '2π'], [0, '0'], [1, '1']])('write the angle %f as %s', (value, text) => {
    expect(coordinateText({ type: 'polar' }, 1, value)).toBe(text)
  })

  it('leave a distance a number, also when it is π', () => {
    expect(coordinateText({ type: 'polar' }, 0, Math.PI)).toBe('3.142')
  })

  it('see an angle in an own mapping by its range', () => {
    const own = { ...newCoordinates('own', '2d'), u: [0, 3], v: [0, 2 * Math.PI] } as ReturnType<typeof newCoordinates>
    expect(anglesOf(own)).toContain(1)
    expect(anglesOf(own)).not.toContain(0)
  })
})

describe('formulas with angles', () => {
  const variables = ['theta', 'phi']
  it.each([['2cos(2θ)', '2*cos(2*theta)'], ['θφ', 'theta*phi']])('read %s', (text, code) => {
    const result = toPython(text, { variables })
    expect(result.code).toBe(code)
  })

  it('write the letters only where the angles are variables', () => {
    expect(fromPython('2*theta', variables)).toContain('θ')
    expect(fromPython('2*theta')).toContain('theta')
    expect(textForForm('cos(2*theta)', variables)).toBe(fromPython('cos(2*theta)', variables))
  })
})

describe('objects in other coordinates', () => {
  const place = (r: number, angle: number) => [r * Math.cos(angle), r * Math.sin(angle)] as const
  const vector = (end: readonly number[]): DrawnObject => ({ type: 'vector', start: [0, 0, 0].slice(0, end.length), end, color: '#ff0000' }) as unknown as DrawnObject

  it('are named by the coordinates and not by the place', () => {
    expect(describeObject(vector(place(2, Math.PI / 4)), null, polar).title).toBe('Vector to (2, π/4)')
    // r = 2 straight up is φ = 0
    expect(describeObject(vector([0, 2, 0]), null, spherical).title).toBe('Vector to (2, π/2, π/2)')
  })

  it('say that only the place is known in an own mapping', () => {
    expect(describeObject(vector([1, 2]), null, { mode: '2d', coordinates: newCoordinates('own', '2d') }).title).toBe('Vector to the place (1, 2)')
  })

  it('have the height of the system in front of a graph', () => {
    const curve = { type: 'curve', source: 'plot' } as unknown as DrawnObject
    expect(describeObject(curve, readCall('plot("2*cos(2*theta)")'), polar).title).toBe('r = 2cos(2θ)')
  })
})
