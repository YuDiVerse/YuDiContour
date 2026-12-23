import { describe, expect, it } from 'vitest'
import { applyCommand, copyFrame, type Command } from '../../../src/core/board/commands'
import { MARKER, updateFrameCode } from '../../../src/core/board/frameCode'
import { LIMITS } from '../../../src/core/board/limits'
import type { Board } from '../../../src/core/board/schema'
import { boardOf, frame, freeze } from './helpers'

function run(board: Board, command: Command): Board {
  const result = applyCommand(freeze(board), command)
  if (!result.ok) throw new Error(result.message)
  return result.board
}

const refusal = (board: Board, command: Command) => {
  const result = applyCommand(freeze(board), command)
  return result.ok ? null : result.message
}

/** a holds b and c, and c holds d. */
const family = () => boardOf(frame('a'), frame('b', 'a'), frame('c', 'a'), frame('d', 'c'), frame('other'))
const ids = (board: Board) => board.frames.map(({ id }) => id)
const get = (board: Board, id: string) => board.frames.find(one => one.id === id)!

describe('frames on a board', () => {
  it('adds a frame, and refuses one whose parent is missing', () => {
    expect(ids(run(family(), { type: 'addFrames', frames: [frame('e', 'd')] }))).toEqual(['a', 'b', 'c', 'd', 'other', 'e'])
    expect(refusal(family(), { type: 'addFrames', frames: [frame('e', 'nobody')] })).toContain('a frame that does not exist')
    expect(refusal(family(), { type: 'addFrames', frames: [frame('a')] })).toContain('used by another frame')
  })

  it('refuses more frames than a board can have, and frames that are too deep', () => {
    const many = Array.from({ length: LIMITS.frames }, (_, index) => frame(`f${index}`))
    expect(refusal(boardOf(...many), { type: 'addFrames', frames: [frame('one-more')] })).toBe('A board can have up to 100 frames.')
    const chain = Array.from({ length: LIMITS.depth }, (_, index) => frame(`f${index}`, index === 0 ? null : `f${index - 1}`))
    expect(refusal(boardOf(), { type: 'addFrames', frames: chain })).toBeNull()
    expect(refusal(boardOf(...chain), { type: 'addFrames', frames: [frame('deep', `f${LIMITS.depth - 1}`)] })).toContain('more than 9')
  })

  it('deletes a frame with everything inside it', () => {
    expect(ids(run(family(), { type: 'deleteFrames', ids: ['c'] }))).toEqual(['a', 'b', 'other'])
    expect(ids(run(family(), { type: 'deleteFrames', ids: ['a'] }))).toEqual(['other'])
  })

  it('copies a frame with everything inside it', () => {
    let count = 0
    const board = family()
    const copies = copyFrame(board, 'c', () => `new${count++}`)
    expect(copies.map(({ id, parentId }) => [id, parentId])).toEqual([['new0', 'a'], ['new1', 'new0']])
    expect(copies[0].bounds).toEqual({ x: -4, y: -6, width: 10, height: 10 })
    expect(copies[0].origin).toEqual([1, -1, 0])
    expect(copies[1].origin).toEqual([0, 0, 0])
    expect(run(board, { type: 'addFrames', frames: copies }).frames).toHaveLength(7)
  })

  it('moves the border together with the origin, and tells the code', () => {
    const moved = get(run(family(), { type: 'moveFrame', id: 'b', by: [2, 3, 0] }), 'b')
    expect(moved.origin).toEqual([2, 3, 0])
    expect(moved.bounds).toEqual({ x: -3, y: -2, width: 10, height: 10 })
    expect(moved.code).toContain('origin = np.array([2, 3])')
  })
})

describe('code and parameters', () => {
  const withCode = (code: string) => boardOf(frame('a', null, { code }))

  it('changes only the part above the marker', () => {
    const board = withCode(`old header\n${MARKER}\ndraw([1, k])\n`)
    const code = get(run(board, { type: 'setParameters', id: 'a', parameters: [{ name: 'k', value: 2.5 }] }), 'a').code
    expect(code).toMatch(/^import math/)
    expect(code).toContain('k = 2.5')
    expect(code.endsWith(`${MARKER}\ndraw([1, k])\n`)).toBe(true)
    expect(code).not.toContain('old header')
  })

  it('keeps all code when the marker is gone', () => {
    const code = get(run(withCode('draw([1, 2])'), { type: 'changeFrame', id: 'a', changes: { origin: [7, 0, 0] } }), 'a').code
    expect(code).toContain('origin = np.array([7, 0])')
    expect(code.endsWith(`${MARKER}\ndraw([1, 2])`)).toBe(true)
  })

  it('does not let its own old lines win when only the marker is gone', () => {
    const parameters = [{ name: 't1', value: 0 }]
    const before = updateFrameCode({ ...frame('a', null, { parameters }), code: `${MARKER}\ndraw([t1, 2])\nt2 = 5  # mine` })
    for (const code of [before.replace(`${MARKER}\n`, ''), before.replace(`${MARKER}\n`, '').replaceAll('\n', '\r\n')]) {
      const board = boardOf(frame('a', null, { parameters, code }))
      const after = get(run(board, { type: 'setParameters', id: 'a', parameters: [{ name: 't1', value: 3 }] }), 'a').code
      expect(after.match(/^t1 = .*/gm)).toEqual(['t1 = 3  # Parameter slider value'])
      expect(after.match(/^origin = /gm)).toHaveLength(1)
      expect(after.match(/^basis_matrix = /gm)).toHaveLength(1)
      expect(after).toContain('draw([t1, 2])')
      expect(after).toContain('t2 = 5  # mine')
    }
  })

  it.each(['1k', 'a b', '', 'x\nimport os', 'lambda', 'np', 'é'])('refuses the parameter name %j', name => {
    expect(refusal(family(), { type: 'setParameters', id: 'a', parameters: [{ name, value: 1 }] })).toMatch(/^parameters\[0\]\.name /)
  })

  it('refuses the same name twice, a value that is no number, and code that is too long', () => {
    const twice = [{ name: 'k', value: 1 }, { name: 'k', value: 2 }]
    expect(refusal(family(), { type: 'setParameters', id: 'a', parameters: twice })).toContain('same name twice')
    expect(refusal(family(), { type: 'setParameters', id: 'a', parameters: [{ name: 'k', value: NaN }] })).toContain('must be a number')
    expect(refusal(family(), { type: 'setCode', id: 'a', code: 'x'.repeat(LIMITS.codeBytes + 1) })).toContain('larger than 50 KB')
  })

  it('refuses a board that gets too large', () => {
    const code = '\u0000'.repeat(20_000) // six bytes each in the file
    const board = boardOf(...['a', 'b', 'c', 'd', 'e'].map(id => frame(id, null, { code: id === 'e' ? '' : code })))
    expect(refusal(board, { type: 'setCode', id: 'e', code })).toContain('The limit is 512 KB')
  })
})

describe('switching between 2D and 3D', () => {
  const USER_CODE = 'plot("x**2", -5, 5)  # mine'

  it('keeps the code and everything else, there and back', () => {
    const one = frame('a', null, { origin: [1, 2, 3], view: { x: 1, y: 2, zoom: 3 }, gridStep: 2 })
    const start = boardOf({ ...one, code: updateFrameCode({ ...one, code: `${MARKER}\n${USER_CODE}` }) })
    const in3D = run(start, { type: 'setMode', id: 'a', mode: '3d' })
    expect(get(in3D, 'a').code).toContain(USER_CODE)
    expect(get(in3D, 'a').code).toContain('origin = np.array([1, 2, 3])')
    expect(run(in3D, { type: 'setMode', id: 'a', mode: '2d' })).toEqual(start)
  })

  it('changes the frames inside as well, because a 2D frame has no place in a 3D view', () => {
    const in3D = run(family(), { type: 'setMode', id: 'c', mode: '3d' })
    expect(in3D.frames.map(({ mode }) => mode)).toEqual(['2d', '2d', '3d', '3d', '2d'])
    expect(refusal(in3D, { type: 'setMode', id: 'd', mode: '2d' })).toBe('A frame inside a 3D frame is always 3D.')
  })
})

describe('checks', () => {
  it('returns the same board when nothing changes', () => {
    const board = freeze(family())
    const nothing: Command[] = [
      { type: 'addFrames', frames: [] },
      { type: 'deleteFrames', ids: ['nobody'] },
      { type: 'moveFrame', id: 'a', by: [0, 0, 0] },
      { type: 'setMode', id: 'a', mode: '2d' },
      { type: 'setCode', id: 'a', code: board.frames[0].code },
      { type: 'setParameters', id: 'a', parameters: [] },
      { type: 'changeFrame', id: 'a', changes: { gridStep: 1 } },
      { type: 'changeSettings', changes: { name: 'My board' } },
    ]
    for (const command of nothing) expect(run(board, command), command.type).toBe(board)
  })

  it.each<[Command, string]>([
    [{ type: 'setCode', id: 'nobody', code: '' }, 'does not exist any more'],
    [{ type: 'changeFrame', id: 'a', changes: { gridStep: 0 } }, 'gridStep must be at least 0.25'],
    [{ type: 'changeFrame', id: 'a', changes: { origin: [Infinity, 0, 0] } }, 'origin[0] is a number that is too large'],
    [{ type: 'moveFrame', id: 'a', by: [1e13, 0, 0] }, 'origin[0] must be at most 1000000000000'],
    [{ type: 'changeSettings', changes: { name: '  ' } }, 'settings.name must not be empty'],
  ])('refuses %j', (command, message) => expect(refusal(family(), command)).toContain(message))
})
