import type { UpAxis } from '../core/board/space'

/** Which axis points up in 3D: z as in textbooks, or y. It changes the view and not the data, so it belongs to the user and not to a board. */

const KEY = 'yudimath-up-axis'
const listeners = new Set<() => void>()

function stored(): UpAxis {
  try {
    return localStorage.getItem(KEY) === 'y' ? 'y' : 'z'
  } catch {
    // Storage can be blocked. Then the choice lasts until the page closes
    return 'z'
  }
}

let current = stored()

export const upAxis = () => current

export function chooseUpAxis(axis: UpAxis): void {
  current = axis
  try {
    localStorage.setItem(KEY, axis)
  } catch { /* See `stored` */ }
  listeners.forEach(listener => listener())
}

export function onUpAxisChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
