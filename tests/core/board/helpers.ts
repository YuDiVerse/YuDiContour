import { newBoard, newFrame } from '../../../src/core/board/create'
import type { Board, Frame } from '../../../src/core/board/schema'

export const frame = (id: string, parentId: string | null = null, changes: Partial<Frame> = {}): Frame => ({
  ...newFrame({ id, parentId, mode: '2d', origin: [0, 0, 0], bounds: { x: -5, y: -5, width: 10, height: 10 } }),
  ...changes,
})

export const boardOf = (...frames: Frame[]): Board => ({ ...newBoard('board'), frames })

/** Makes a change that would change the original as well fail, instead of passing by accident. */
export function freeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    Object.values(value).forEach(freeze)
  }
  return value
}
