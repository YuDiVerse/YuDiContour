// In its own file because it is slow: files run at the same time, tests in one file do not
import { describe, it, expect } from 'vitest'
import { findContourPoints } from '../../src/utils/contourFinding'

describe('findContourPoints: performance with various grid resolutions', () => {
  it('should work with low resolution (50)', () => {
    const start = performance.now()
    const contours = findContourPoints('x**2 + y**2 - 16', -10, 10, -10, 10, 50)
    const duration = performance.now() - start

    expect(contours.length).toBeGreaterThan(0)
    expect(duration).toBeLessThan(1000) // Should complete in under 1 second
  })

  it('should work with medium resolution (200)', () => {
    const start = performance.now()
    const contours = findContourPoints('x**2 + y**2 - 16', -10, 10, -10, 10, 200)
    const duration = performance.now() - start

    expect(contours.length).toBeGreaterThan(0)
    expect(duration).toBeLessThan(5000) // Should complete in under 5 seconds
  })

  it('should work with high resolution (500)', () => {
    const start = performance.now()
    const contours = findContourPoints('x**2 + y**2 - 16', -10, 10, -10, 10, 500)
    const duration = performance.now() - start

    expect(contours.length).toBeGreaterThan(0)
    expect(duration).toBeLessThan(30000) // Should complete in under 30 seconds
  }, 30_000)

  it('should use adaptive resolution when not specified', () => {
    const contours = findContourPoints('x**2 + y**2 - 16', -10, 10, -10, 10)

    expect(contours.length).toBeGreaterThan(0)
    const mainContour = contours[0]
    expect(mainContour.length).toBeGreaterThan(10)
  })
})
