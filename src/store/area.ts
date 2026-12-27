import type { View } from '../core/board/schema'
import type { Size } from '../core/math/camera'

/** The part of the window that shows the board. The panels take the rest. `render2d/view.ts` measures it. */

let size: Size | null = null
const listeners = new Set<() => void>()

export const areaSize = (): Size => size ?? { width: window.innerWidth, height: window.innerHeight }

export function setAreaSize(next: Size): void {
  if (size?.width === next.width && size.height === next.height) return
  size = next
  listeners.forEach(listener => listener())
}

export function onAreaChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** What the dock covers of the area, in pixels from its left and its lower side. */
let covered = { left: 0, bottom: 0 }
export const setCovered = (next: typeof covered) => { covered = next }

/** The part that nothing covers. A frame that is brought into view lies there. */
export function freeSize(): Size {
  const { width, height } = areaSize()
  return { width: Math.max(1, width - covered.left), height: Math.max(1, height - covered.bottom) }
}

/** The same, in a frame that fills the area. */
export function freeBox(): { min: [number, number]; max: [number, number] } {
  const { width, height } = areaSize()
  return { min: [covered.left, 0], max: [Math.max(covered.left + 1, width), Math.max(1, height - covered.bottom)] }
}

/** A view has the middle of the whole area. This one has the middle of the free part, with the same picture. */
export const toFree = ({ x, y, zoom }: View): View => ({ x: x + covered.left / 2 / zoom, y: y + covered.bottom / 2 / zoom, zoom })
export const fromFree = ({ x, y, zoom }: View): View => ({ x: x - covered.left / 2 / zoom, y: y - covered.bottom / 2 / zoom, zoom })
