import { expect, it } from 'vitest'
import { linesOf } from '../../../src/core/text/lines'

const widthOf = (text: string) => text.length

it('breaks between words where a line would be too wide', () => {
  expect(linesOf('one two three', 7, widthOf)).toEqual(['one two', 'three'])
  expect(linesOf('one two three', Infinity, widthOf)).toEqual(['one two three'])
})
it('keeps the lines and the empty lines of the text', () => {
  expect(linesOf('one\r\n\ntwo', 10, widthOf)).toEqual(['one', '', 'two'])
})
it('breaks a word that is wider than a line', () => {
  expect(linesOf('a abcdefgh b', 3, widthOf)).toEqual(['a', 'abc', 'def', 'gh', 'b'])
  // Every letter has a line of its own, and nothing gets lost
  expect(linesOf('abc', 0.5, widthOf)).toEqual(['a', 'b', 'c'])
})
