import { describe, expect, it } from 'vitest'
import { applyCommand } from '../../../src/core/board/commands'
import { coordinatesInMode, coordinatesOfPlace, newCoordinates, straightAxes, systemsIn } from '../../../src/core/board/coordinates'
import { execute, startHistory, undo } from '../../../src/core/board/history'
import { hasSameInputs, hasWork } from '../../../src/core/board/inputs'
import { checkBoard } from '../../../src/core/board/file'
import type { Board, Coordinates, Mode } from '../../../src/core/board/schema'
import { boardOf, frame } from './helpers'

const set = (board: Board, coordinates: Coordinates | null, id = 'a') => applyCommand(board, { type: 'setCoordinates', id, coordinates })
const problemsOf = (coordinates: unknown, mode: Mode = '2d') => {
  const result = checkBoard({ ...boardOf(), frames: [{ ...frame('a', null, { mode }), coordinates }] })
  return result.ok ? [] : result.problems
}

describe('the coordinates of a frame', () => {
  it('are one step of undo, and null takes them away', () => {
    const board = boardOf(frame('a'))
    const polar = execute(startHistory(board), { type: 'setCoordinates', id: 'a', coordinates: { type: 'polar' } }, 0)
    if (!polar.ok) throw new Error(polar.message)
    expect(polar.history.board.frames[0].coordinates).toEqual({ type: 'polar' })
    expect(undo(polar.history).board).toEqual(board)
    const back = execute(polar.history, { type: 'setCoordinates', id: 'a', coordinates: null }, 1e6)
    expect(back.ok && back.history.board.frames).toEqual(board.frames)
  })

  it.each(['2d', '3d'] as const)('can be each system of its mode in %s, and are read back from a file', mode => {
    for (const type of systemsIn(mode)) {
      const coordinates = { ...newCoordinates(type, mode), straight: straightAxes(newCoordinates(type, mode), mode, null) }
      expect(problemsOf(JSON.parse(JSON.stringify(coordinates)), mode), type).toEqual([])
      expect(problemsOf(coordinates, mode === '2d' ? '3d' : '2d'), type).not.toEqual([])
    }
  })

  it.each([
    ['no axis with a logarithm', { type: 'logarithmic', x: false, y: false, base: 10 }],
    ['a base that is 1', { type: 'logarithmic', x: true, y: false, base: 1 }],
    ['an unknown system', { type: 'elliptic' }],
    ['a range that ends before it begins', { ...newCoordinates('own', '2d'), u: [2, 1] }],
    ['an empty formula', { ...newCoordinates('own', '2d'), x: ' ' }],
    ['a formula that is too long', { ...newCoordinates('own', '2d'), x: 'u'.repeat(301) }],
    ['a third formula in the plane', { ...newCoordinates('own', '2d'), z: 'u' }],
    ['axes that are flat', { type: 'polar', straight: { shift: [0, 0], scale: [1, 0] } }],
    ['too many axes', { type: 'polar', straight: { shift: [0, 0, 0], scale: [1, 1, 1] } }],
    ['something more', { type: 'polar', script: 'x' }],
  ])('refuses %s', (_, coordinates) => {
    expect(problemsOf(coordinates).length).toBeGreaterThan(0)
  })

  it('cannot be bent while another frame is inside, and no frame can go into a bent one', () => {
    const family = boardOf(frame('a'), frame('b', 'a'))
    const refused = set(family, { type: 'polar' })
    expect(refused.ok ? '' : refused.message).toContain('cannot be inside one with bent coordinates')
    const inside = set(family, { type: 'polar' }, 'b')
    expect(inside.ok).toBe(true)
    const polar = set(boardOf(frame('a')), { type: 'polar' })
    const added = applyCommand(polar.ok ? polar.board : family, { type: 'addFrames', frames: [frame('c', 'a')] })
    expect(added.ok ? '' : added.message).toContain('cannot be inside one with bent coordinates')
  })

  it('follow the mode of the frame', () => {
    expect(coordinatesInMode({ type: 'polar', bendsShapes: true }, '3d')).toEqual({ type: 'cylindrical', bendsShapes: true })
    expect(coordinatesInMode({ type: 'cylindrical', straight: { shift: [0, 0, 0], scale: [1, 1, 1] } }, '2d')).toEqual({ type: 'polar' })
    expect(coordinatesInMode({ type: 'spherical' }, '2d')).toBeUndefined()
    const own = newCoordinates('own', '2d')
    expect(problemsOf(coordinatesInMode(own, '3d'), '3d')).toEqual([])
    expect(coordinatesInMode(coordinatesInMode(own, '3d')!, '2d')).toEqual(own)
    // There is no w in 2D
    expect(coordinatesInMode(newCoordinates('own', '3d'), '2d')).toEqual(own)
  })

  it('need a new run, and the grid of an own mapping needs one without code', () => {
    const plain = frame('a')
    expect(hasSameInputs(plain, { ...plain, coordinates: { type: 'polar' } })).toBe(false)
    expect(hasSameInputs({ ...plain, coordinates: { type: 'polar' } }, { ...plain, coordinates: { type: 'polar' } })).toBe(true)
    expect([undefined, 'polar', 'own'].map(type => hasWork({ code: ' ', coordinates: type ? newCoordinates(type as 'polar', '2d') : undefined }))).toEqual([false, false, true])
  })

  it('say where a place is, and nothing when only Python knows it', () => {
    expect(coordinatesOfPlace(undefined, [3, 4])).toEqual([3, 4])
    const [r, angle] = coordinatesOfPlace({ type: 'polar' }, [3, 4])!
    expect([r, angle]).toEqual([5, Math.atan2(4, 3)])
    expect(coordinatesOfPlace({ type: 'polar', straight: { shift: [1, 2], scale: [2, 4] } }, [3, 4])).toEqual([1, 0.5])
    expect(coordinatesOfPlace(newCoordinates('own', '2d'), [3, 4])).toBeNull()
  })
})
