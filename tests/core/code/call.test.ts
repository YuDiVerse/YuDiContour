import { describe, expect, it } from 'vitest'
import { appendLine, partsOf, pythonText, readCall, replaceLine, writeCall } from '../../../src/core/code/call'

describe('readCall', () => {
  it('reads values and names', () => {
    const call = readCall("  draw_points([[1, 2], [-3.5, 1e2]], color='#f00', size=9)")!
    expect(call.name).toBe('draw_points')
    expect(call.positional.map(({ value }) => value)).toEqual([[[1, 2], [-3.5, 100]]])
    expect(call.named.get('color')?.value).toBe('#f00')
    expect(call.named.get('size')?.value).toBe(9)
  })

  it('keeps what has to be calculated as text', () => {
    const call = readCall('draw([2*a, f(1, 2)], True, None)')!
    expect(call.positional.map(({ value }) => value)).toEqual([undefined, true, null])
    expect(partsOf(call.positional[0])).toEqual(['2*a', 'f(1, 2)'])
  })

  it('reads texts with quotes, commas and backslashes', () => {
    expect(readCall(String.raw`show_formula(r'\frac{a}{b}, c', [0, 0])`)!.positional[0].value).toBe(String.raw`\frac{a}{b}, c`)
    expect(readCall(String.raw`f('it\'s', "a\\b")`)!.positional.map(({ value }) => value)).toEqual(["it's", 'a\\b'])
  })

  it.each(['x = 1', 'draw([1, 2]); draw([2, 1])', 'draw([1, 2]', 'draw([1, 2]) # red', 'for x in y:', "draw('a)", 'draw(a=1, 2)', 'draw(*a)', 'f(1)(2)', 'draw(1,,2)', ''])(
    'leaves "%s" alone', line => {
      expect(readCall(line)).toBeNull()
    })
})

it('writes a call, and a text that Python reads as the same text', () => {
  expect(writeCall('plot', [pythonText('x**2'), '-5', '5'], { color: "'#ff0000'", size: undefined })).toBe("plot('x**2', -5, 5, color='#ff0000')")
  for (const text of ["it's", '\\frac{a}{b}', 'a\nb', '\\new']) {
    expect(readCall(writeCall('f', [pythonText(text)]))!.positional[0].value).toBe(text)
  }
})

it('changes one line of the code', () => {
  expect(replaceLine('a\nb\nc', 2, 'x')).toBe('a\nx\nc')
  expect(replaceLine('a\nb\nc', 2, null)).toBe('a\nc')
  expect(appendLine('a\n\n', 'b')).toBe('a\nb')
  expect(appendLine('', 'b')).toBe('b')
})
