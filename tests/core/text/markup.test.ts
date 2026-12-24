import { expect, it } from 'vitest'
import { readMarkup, readPieces } from '../../../src/core/text/markup'

it('knows bold text, code and formulas', () => {
  expect(readPieces('The **area** is `det(A)`, so $\\det A = 0$ and \\(x^2\\).')).toEqual([
    { type: 'text', text: 'The ' }, { type: 'bold', text: 'area' }, { type: 'text', text: ' is ' }, { type: 'code', text: 'det(A)' },
    { type: 'text', text: ', so ' }, { type: 'formula', text: '\\det A = 0' }, { type: 'text', text: ' and ' }, { type: 'formula', text: 'x^2' }, { type: 'text', text: '.' },
  ])
  expect(readPieces('$$\\int_0^1 x$$')).toEqual([{ type: 'formula', text: '\\int_0^1 x' }])
})

it.each(['It costs $5 or $6.', 'a * b ** c', '2 $ and 3 $', '[a link](https://example.org)', '<img src=x onerror=alert(1)>', 'half of `code'])('leaves %s as a text', text => {
  expect(readPieces(text)).toEqual([{ type: 'text', text }])
})

it('makes paragraphs, lists and blocks of code', () => {
  expect(readMarkup('# Title\n\nOne\ntwo\n\n- a\n- **b**\n\n1. c\n```python\nplot("x")\n\n- 1\n```\nEnd\n```\nopen')).toEqual([
    { type: 'paragraph', pieces: [{ type: 'bold', text: 'Title' }] },
    { type: 'paragraph', pieces: [{ type: 'text', text: 'One\ntwo' }] },
    { type: 'list', isNumbered: false, items: [[{ type: 'text', text: 'a' }], [{ type: 'bold', text: 'b' }]] },
    { type: 'list', isNumbered: true, items: [[{ type: 'text', text: 'c' }]] },
    { type: 'code', text: 'plot("x")\n\n- 1' },
    { type: 'paragraph', pieces: [{ type: 'text', text: 'End' }] },
    { type: 'code', text: 'open' },
  ])
})

it('is quick with a long text that never ends a mark', () => {
  const start = performance.now()
  for (const mark of ['**a', '$a', '\\(a', '\\[a', '`a', '$$a']) readMarkup(mark.repeat(5_000))
  expect(performance.now() - start).toBeLessThan(2000)
})
