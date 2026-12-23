import { describe, expect, it } from 'vitest'
import { parseColour, splitColour } from '../../../src/core/board/colour'

describe('parseColour', () => {
  it.each([
    ['#ff0000', '#ff0000'],
    ['#F00', '#ff0000'],
    ['0f0', '#00ff00'],
    ['#00F8', '#0000ff88'],
    ['#3B82F680', '#3b82f680'],
    ['#ff0000ff', '#ff0000'],
    ['#f00f', '#ff0000'],
    [' #abc ', '#aabbcc'],
  ])('reads %s as %s', (text, expected) => expect(parseColour(text)).toBe(expected))

  it.each(['', '#', 'red', '#ff', '#12345', '#1234567', '#123456789', '#gg0000', 'rgb(1,2,3)', '#ff0000;x'])(
    'refuses %j', text => expect(parseColour(text)).toBeNull())
})

it('splits a colour into its opaque part and its alpha', () => {
  expect(splitColour('#ff000080')).toEqual({ rgb: '#ff0000', alpha: 128 / 255 })
  expect(splitColour('#ff0000')).toEqual({ rgb: '#ff0000', alpha: 1 })
})
