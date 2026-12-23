import { describe, expect, it, vi } from 'vitest'
import { validateColor } from '../../src/utils/pythonValidation'
import { fillDeterminantImplementation } from '../../src/utils/pythonDeterminantFill'
import { materialColour } from '../../src/utils/rendering3D'

describe('colours in the Python functions', () => {
  it.each([['#F00', '#ff0000'], ['#ff000080', '#ff000080'], ['00ff00', '#00ff00'], [undefined, '#3b82f6'], [null, '#3b82f6']])(
    'reads %j as %s', (given, expected) => expect(validateColor(given)).toBe(expected))

  it.each(['red', '', '#12', 5, ['#ff0000']])('tells the user that %j is not a colour', given => {
    expect(() => validateColor(given)).toThrow(/^The color .* is not valid\. Write it as '#ff0000'/)
  })

  it.each([[undefined, '#3b82f680'], ['#f00', '#ff000080'], ['#ff000020', '#ff000020'], ['#ff0000ff', '#ff0000'], ['#f00f', '#ff0000']])(
    'fills a determinant with %j as %s', (given, expected) => {
      const store = vi.fn()
      const none = () => undefined
      fillDeterminantImplementation([[[1, 0], [0, 1]], given], 'frame', none, none, none, none, none, none, store)
      expect(store).toHaveBeenCalledWith(expect.objectContaining({ color: expected }))
    })
})

it('gives Three.js the transparency apart from the colour', () => {
  expect(materialColour('#ff000080')).toEqual({ color: 0xff0000, opacity: 128 / 255, transparent: true })
  expect(materialColour('#00ff00', 0.5)).toEqual({ color: 0x00ff00, opacity: 0.5, transparent: true })
  expect(materialColour(0x0000ff)).toEqual({ color: 0x0000ff, opacity: 1, transparent: false })
})
