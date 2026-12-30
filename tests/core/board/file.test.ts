import { describe, expect, it } from 'vitest'
import { byteLength, LIMITS } from '../../../src/core/board/limits'
import { readBoard, renewBoard, withoutSource, writeBoard } from '../../../src/core/board/file'
import { boardOf, frame } from './helpers'

const problems = (text: string) => {
  const result = readBoard(text)
  return result.ok ? [] : result.problems
}

/** A good board as a file, with another value at one place, such as `frames.1.view.zoom`. Undefined takes it away. */
function broken(path: string, value: unknown): string {
  const board: unknown = JSON.parse(writeBoard(boardOf(frame('a'), frame('b', 'a'), frame('c', 'b'))))
  const parts = path.split('.')
  const last = parts.pop()!
  const parent = parts.reduce((inside, part) => (inside as Record<string, unknown>)[part], board) as Record<string, unknown>
  parent[last] = value
  return JSON.stringify(board)
}

const good = writeBoard(boardOf(frame('a')))

const HOSTILE: [string, string, RegExp][] = [
  ['an empty file', '', /not complete JSON/],
  ['a file that is no JSON', '<html></html>', /not complete JSON/],
  ['a file that was cut off', good.slice(0, 300), /not complete JSON/],
  ['JSON that is no board', '[1, 2, 3]', /not a Contour board/],
  ['null', 'null', /not a Contour board/],
  ['a file of another program', '{"version":"1.0.0","frames":[]}', /not a Contour board/],
  ['a newer version', broken('version', 4), /newer version/],
  ['the version before', broken('version', 1), /older version/],
  ['an old or invented version', broken('version', -1), /^version must be 3$/],
  ['a file that is too large', broken('settings.name', 'x'.repeat(LIMITS.boardBytes)), /The limit is 512 KB/],
  ['deep nesting', good.replace('"frames":[', `"frames":[${'['.repeat(200_000)}${']'.repeat(200_000)},`), /^frames\[0\] must be an object/],
  ['a deep object as a setting', broken('settings.gridStep', JSON.parse('{"a":'.repeat(5000) + '1' + '}'.repeat(5000))), /^settings\.gridStep must be a number$/],
  ['__proto__ at the top', good.replace('{', '{"__proto__":{"isAdmin":true},'), /parts that a board does not have: __proto__/],
  ['__proto__ in a frame', good.replace('"id":"a"', '"id":"a","__proto__":{"code":"x"}'), /^frames\[0\] .*__proto__/],
  ['an id that every object has', broken('frames.0.id', 'constructor'), /^frames\[0\]/],
  ['a constructor', broken('frames.1.constructor', { prototype: { x: 1 } }), /^frames\[1\] .*constructor/],
  ['a number that is infinite', good.replace('"origin":[0', '"origin":[1e999'), /^frames\[0\]\.origin\[0\] is a number that is too large$/],
  ['a huge number', broken('frames.2.bounds.width', 1e300), /^frames\[2\]\.bounds\.width must be at most 1000000000000$/],
  ['a zoom of zero', broken('frames.1.view.zoom', 0), /^frames\[1\]\.view\.zoom must be at least /],
  ['a text in place of a number', broken('frames.1.origin.2', '1; import os'), /^frames\[1\]\.origin\[2\] must be a number$/],
  ['a missing part', broken('frames.0.code', undefined), /^frames\[0\]\.code must be a text$/],
  ['a frame that is null', broken('frames.1', null), /^frames\[1\] must be an object$/],
  ['frames that are no list', broken('frames', { length: 1e9 }), /^frames must be a list$/],
  ['too many frames', broken('frames', Array.from({ length: 101 }, (_, i) => frame(`f${i}`))), /^frames must not have more than 100 entries$/],
  ['two frames with the same id', broken('frames.1.id', 'a'), /^frames\[1\]\.id is used by another frame/],
  ['an id with HTML', broken('frames.0.id', '<img src=x onerror=alert(1)>'), /^frames\[0\]\.id has characters/],
  ['a parent that is missing', broken('frames.1.parentId', 'nobody'), /^frames\[1\]\.parentId names a frame that does not exist$/],
  ['a frame that is its own parent', broken('frames.0.parentId', 'a'), /^frames\[0\] is inside itself$/],
  ['a cycle of three frames', broken('frames.0.parentId', 'c'), /^frames\[0\] is inside itself$/],
  ['a chain that is too deep', writeBoard(boardOf(...Array.from({ length: 50 }, (_, i) => frame(`f${i}`, i === 0 ? null : `f${i - 1}`, { code: '' })))), /^frames\[10\] is inside more than 9 other frames$/],
  ['a 2D frame in a 3D frame', broken('frames.0.mode', '3d'), /^frames\[1\]\.mode must be "3d"/],
  ['an unknown mode', broken('frames.0.mode', '4d'), /^frames\[0\]\.mode must be "2d" or "3d"$/],
  ['code that is too long', broken('frames.0.code', 'é'.repeat(30_000)), /^frames\[0\]\.code must not be larger than 50 KB$/],
  ['a parameter name that is code', broken('frames.0.parameters', [{ name: 'k = 1\nimport os #', value: 1, min: -100, max: 100, step: 0.1 }]), /^frames\[0\]\.parameters\[0\]\.name has characters/],
  ['a slider without a range', broken('frames.0.parameters', [{ name: 'k', value: 1, min: 2, max: 2, step: 1 }]), /^frames\[0\]\.parameters\[0\] needs a smallest value/],
  ['a slider outside of its range', broken('frames.0.parameters', [{ name: 'k', value: 9, min: 0, max: 2, step: 1 }]), /^frames\[0\]\.parameters\[0\] has a value outside/],
  ['a camera inside its target', broken('frames.0.camera.position', [0, 0, 0]), /^frames\[0\]\.camera must not have its position at its target$/],
  ['results that a file must not bring', broken('frames.0.functions', [{ expression: 'fetch("//x")' }]), /^frames\[0\] has parts that a board does not have: functions$/],
]

describe('reading a board', () => {
  it.each(HOSTILE)('refuses %s and names the place', (_, text, message) => {
    const found = problems(text)
    expect(found[0]).toMatch(message)
    for (const problem of found) expect(problem.length).toBeLessThan(200)
    expect(({} as Record<string, unknown>).isAdmin).toBeUndefined()
  })

  it('is fast even for a file that is wrong everywhere', () => {
    const start = performance.now()
    expect(problems(`{"format":"yudimath-board","version":3,"frames":[${'0,'.repeat(200_000)}0]}`).length).toBeGreaterThan(0)
    expect(performance.now() - start).toBeLessThan(3000)
  })

  it('gives back what was written', () => {
    const board = boardOf(
      frame('a', null, { mode: '3d', parameters: [{ name: 'k', value: -0.1, min: -100, max: 100, step: 0.1 }], code: 'print("é 😀 </script>")' }), frame('b', 'a', { mode: '3d' }))
    expect(readBoard(writeBoard(board))).toEqual({ ok: true, board })
    expect(readBoard(`\uFEFF${writeBoard(board)}`)).toEqual({ ok: true, board })
  })

  it('knows which shared board it is a copy of, and does not tell others', () => {
    const copy = { ...boardOf(frame('a')), source: { link: 'abcdefghijklmnopqrstu_-1', title: 'Theirs' } }
    expect(readBoard(writeBoard(copy))).toEqual({ ok: true, board: copy })
    expect(writeBoard(withoutSource(copy))).toBe(writeBoard(boardOf(frame('a'))))
    for (const link of ['javascript:alert(1)', '../boards/00000000000000', '']) expect(readBoard(writeBoard({ ...copy, source: { link, title: 'x' } })).ok).toBe(false)
  })

  it('gives new ids that still fit together', () => {
    let count = 0
    const renewed = renewBoard(boardOf(frame('a'), frame('b', 'a'), frame('c', 'b')), () => `new${count++}`)
    expect(renewed.id).toBe('new0')
    expect(renewed.frames.map(({ id, parentId }) => [id, parentId])).toEqual([['new1', null], ['new2', 'new1'], ['new3', 'new2']])
  })
})

it('needs less than 50 KB for a board with ten plots', () => {
  const frames = Array.from({ length: 10 }, (_, index) => {
    const one = frame(`5f0c2a4e-8f8e-4c55-9d5e-${100000000000 + index}`, null, { mode: index < 5 ? '2d' : '3d' })
    return { ...one, code: `${one.code}\nplot(lambda x: np.sin(${index} * x) / x, x_min=-10, x_max=10, color='#ff0000')\n` }
  })
  expect(byteLength(writeBoard(boardOf(...frames)))).toBeLessThan(50 * 1024)
})
