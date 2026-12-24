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
