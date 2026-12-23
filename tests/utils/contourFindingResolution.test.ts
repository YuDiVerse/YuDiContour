// In its own file because it is slow: files run at the same time, tests in one file do not.
// The time limit is generous, because the other checks use the processor at the same time.
import { describe, it, expect } from 'vitest'
import { findContourPoints } from '../../src/utils/contourFinding'

describe('findContourPoints with various grid resolutions', { timeout: 30_000 }, () => {
  it('should work with low resolution (50)', () => {
    const contours = findContourPoints('x**2 + y**2 - 16', -10, 10, -10, 10, 50)

    expect(contours.length).toBeGreaterThan(0)
  })

  it('should work with medium resolution (200)', () => {
    const contours = findContourPoints('x**2 + y**2 - 16', -10, 10, -10, 10, 200)

    expect(contours.length).toBeGreaterThan(0)
  })

  it('should work with high resolution (500)', () => {
    const contours = findContourPoints('x**2 + y**2 - 16', -10, 10, -10, 10, 500)

    expect(contours.length).toBeGreaterThan(0)
  })

  it('should use adaptive resolution when not specified', () => {
    const contours = findContourPoints('x**2 + y**2 - 16', -10, 10, -10, 10)

    expect(contours.length).toBeGreaterThan(0)
    const mainContour = contours[0]
    expect(mainContour.length).toBeGreaterThan(10)
  })
})
