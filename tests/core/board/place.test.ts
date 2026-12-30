import { describe, expect, it } from 'vitest'
import { LIMITS } from '../../../src/core/board/limits'
import { boxOf, placedNewFrame, viewOfBoxes, viewWithBox } from '../../../src/core/board/place'
import { frameSchema, type Frame, type View } from '../../../src/core/board/schema'

const VIEW: View = { x: 0, y: 0, zoom: 50 }
const DESKTOP = { width: 1000, height: 700 }
const PHONE = { width: 390, height: 500 }

describe('placedNewFrame', () => {
  it('puts the first frame in the middle, and it shows the usual range', () => {
    const frame = placedNewFrame([], VIEW, DESKTOP, { id: 'a', mode: '2d' })
    expect(frameSchema.safeParse(frame).success).toBe(true)
    const { x, y, width, height } = frame.bounds
    expect([x + width / 2, y + height / 2]).toEqual([0, 0])
    expect(width / frame.view.zoom / 2).toBeGreaterThan(5)
  })

  it.each([['desktop', DESKTOP], ['phone', PHONE]])('puts more frames beside the others on a %s', (_, area) => {
    const frames: Frame[] = []
    for (let index = 0; index < 8; index++) frames.push(placedNewFrame(frames, VIEW, area, { id: `f${index}`, mode: '2d' }))
    for (const a of frames) {
      expect(a.bounds.width * VIEW.zoom).toBeLessThan(area.width)
      for (const b of frames) {
        if (a === b) continue
        const [p, q] = [boxOf(a), boxOf(b)]
        expect(p.min[0] >= q.max[0] || q.min[0] >= p.max[0] || p.min[1] >= q.max[1] || q.min[1] >= p.max[1]).toBe(true)
      }
    }
  })

  it.each([1e-5, 0.3, 7, 1e5])('has the same size on the screen at the zoom %s', zoom => {
    const { bounds, view } = placedNewFrame([], { x: 3, y: -2, zoom }, DESKTOP, { id: 'a', mode: '3d' })
    expect(bounds.width * zoom).toBeGreaterThan(400)
    expect(bounds.width * zoom).toBeLessThan(620)
    expect(view.zoom).toBeGreaterThan(0)
  })

  it('can be added when the board is zoomed out as far as it goes', () => {
    const frame = placedNewFrame([], { x: 0, y: 0, zoom: LIMITS.boardZoom[0] }, DESKTOP, { id: 'a', mode: '2d' })
    expect(frameSchema.safeParse(frame).success).toBe(true)
    expect(frame.view.zoom).toBe(LIMITS.frameZoom[1])
  })
})

describe('views', () => {
  it('shows all boxes, but not larger than wanted', () => {
    expect(viewOfBoxes([{ min: [0, 0], max: [100, 10] }, { min: [100, 0], max: [200, 10] }], { width: 1000, height: 1000 }, 50)).toEqual({ x: 100, y: 5, zoom: 4.4 })
    expect(viewOfBoxes([{ min: [0, 0], max: [1, 1] }], { width: 1000, height: 1000 }, 50)!.zoom).toBe(50)
    expect(viewOfBoxes([], DESKTOP, 50)).toBeNull()
  })

  it('moves only as far as needed', () => {
    const inside = { min: [-2, -2], max: [2, 2] } as const
    expect(viewWithBox(VIEW, { min: [...inside.min], max: [...inside.max] }, DESKTOP)).toEqual(VIEW)
    const right = viewWithBox(VIEW, { min: [10, -2], max: [14, 2] }, DESKTOP)
    expect(right.y).toBe(0)
    expect(right.zoom).toBe(50)
    // The right side of the box is at the margin
    expect((14 - right.x) * 50 + 500).toBeCloseTo(940)
    expect(viewWithBox(VIEW, { min: [0, 0], max: [40, 2] }, DESKTOP).zoom).toBeCloseTo(22)
  })
})
