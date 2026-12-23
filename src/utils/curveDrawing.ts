import { frameToScreen } from './frameSpace'
import type { CoordinateFrame, ViewportState } from '../types'

const LINE_WIDTH = 2

/** Draws the curves of a 2D frame. The points are near enough to each other for straight lines. */
export function drawFrameCurves(
  ctx: CanvasRenderingContext2D, frame: CoordinateFrame, viewport: ViewportState,
  canvasWidth: number, canvasHeight: number, allFrames: CoordinateFrame[]
): void {
  if (frame.curves.length === 0) return
  const { origin: [x, y], basis: [i, j] } = frameToScreen(frame, allFrames, viewport, canvasWidth, canvasHeight)
  ctx.save()
  ctx.lineWidth = LINE_WIDTH
  ctx.lineJoin = 'round'
  for (const { dimension, points, ends, color } of frame.curves) {
    if (dimension !== 2) continue
    ctx.strokeStyle = ctx.fillStyle = color
    ctx.beginPath()
    let from = 0
    for (const end of ends) {
      for (let index = from; index < end; index++) {
        const [u, v] = [points[2 * index], points[2 * index + 1]]
        const [px, py] = [x + u * i[0] + v * j[0], y + u * i[1] + v * j[1]]
        if (end - from === 1) ctx.fillRect(px - LINE_WIDTH, py - LINE_WIDTH, 2 * LINE_WIDTH, 2 * LINE_WIDTH)
        else if (index === from) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
      from = end
    }
    ctx.stroke()
  }
  ctx.restore()
}
