import { reverse } from '../core/math/affine'
import { boardToScreen } from '../core/math/camera'
import { zoomAt } from '../core/math/frames'
import type { Vec2 } from '../core/math/vec'
import type { CoordinateFrame, ViewportState } from '../types'
import { FRAME_MAX_ZOOM, FRAME_MIN_ZOOM, MAX_ZOOM, MIN_ZOOM } from './constants'
import { frameToScreen } from './frameSpace'

/** Null when the zoom is already at its limit. `fixed` stays at the same place of the screen. */
function zoomed(viewport: ViewportState, fixed: Vec2, zoom: number, min: number, max: number): ViewportState | null {
  const limited = Math.max(min, Math.min(max, zoom))
  if (limited === viewport.zoom) return null
  const { center: [x, y] } = zoomAt({ center: [viewport.x, viewport.y], zoom: viewport.zoom }, fixed, limited)
  return { ...viewport, x, y, zoom: limited }
}

/** Zooms the board at a point of the screen. */
export function zoomBoard(point: Vec2, zoom: number, viewport: ViewportState, width: number, height: number) {
  const fixed = reverse(boardToScreen(viewport, { width, height }))?.point(point)
  return zoomed(viewport, fixed ?? [viewport.x, viewport.y], zoom, MIN_ZOOM, MAX_ZOOM)
}

/** Zooms what a frame shows at a point of the screen. A maximized frame has the limits of the board. */
export function zoomFrame(
  point: Vec2, factor: number,
  frame: CoordinateFrame, allFrames: CoordinateFrame[], viewport: ViewportState, width: number, height: number
) {
  // Without a way back there is no point under the pointer, so the middle stays
  const fixed = reverse(frameToScreen(frame, allFrames, viewport, width, height))?.point(point)
  const [min, max] = frame.isMaximized ? [MIN_ZOOM, MAX_ZOOM] : [FRAME_MIN_ZOOM, FRAME_MAX_ZOOM]
  return zoomed(frame.viewport, fixed ?? [frame.viewport.x, frame.viewport.y], frame.viewport.zoom * factor, min, max)
}
