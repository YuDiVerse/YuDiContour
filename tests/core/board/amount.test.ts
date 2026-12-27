import { describe, expect, it } from 'vitest'
import { amountOf, isWithinBoard, whyTooMuch } from '../../../src/core/board/amount'
import type { Scene, SceneObject } from '../../../src/core/board/scene'

const dots = (count: number): SceneObject => ({ type: 'points', color: '#000000', dimension: 3, points: new Float64Array(3 * count), size: 1 })
const vector: SceneObject = { type: 'vector', start: [0, 0], end: [1, 1], color: '#ff0000' }
const vectors = (count: number): Scene => Array.from({ length: count }, () => vector)
const text = (length: number): SceneObject => ({ type: 'formula', formula: 'x'.repeat(length), position: [0, 0], color: '#ffffff' })

describe('what the frames of a board draw together', () => {
  it('counts objects, points and texts', () => {
    expect(amountOf([])).toEqual({ objects: 0, points: 0, texts: 0 })
    expect(amountOf([[dots(5), vector], [text(7), dots(2), { type: 'text', text: 'abc', corner: 'top left' }]])).toEqual({ objects: 5, points: 7, texts: 10 })
  })

  it('has room up to the limit, and not for one more', () => {
    const others = [[dots(400_000)], [dots(500_000)]]
    expect(whyTooMuch(others, [dots(100_000)], [])).toBeNull()
    expect(whyTooMuch(others, [dots(100_001)], [])).toMatch(/1,000,000 points, and with this it would be 1,000,001/)
    expect(whyTooMuch([vectors(2000), vectors(1999)], [vector], [])).toBeNull()
    expect(whyTooMuch([vectors(2000), vectors(2000)], [vector], [])).toMatch(/4,000 objects/)
    expect(whyTooMuch([[text(4000)]], [text(46_001)], [])).toMatch(/characters in texts and formulas/)
    expect(isWithinBoard(amountOf([...others, [dots(100_000)]]))).toBe(true)
    expect(isWithinBoard(amountOf([...others, [dots(100_001)]]))).toBe(false)
  })

  it('lets a frame draw less, also when the board has too much already', () => {
    const others = [[dots(900_000)]]
    expect(whyTooMuch(others, [dots(200_000)], [dots(300_000)])).toBeNull()
    expect(whyTooMuch(others, [dots(300_001)], [dots(300_000)])).not.toBeNull()
    // Fewer points are no reason for more objects
    expect(whyTooMuch([vectors(4000)], [vector, vector], [dots(10)])).not.toBeNull()
  })
})
