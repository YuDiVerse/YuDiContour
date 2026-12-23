import { newFrameCode } from './frameCode'
import { BOARD_FORMAT, BOARD_VERSION, type Board, type Camera, type Frame, type View } from './schema'

export const DEFAULT_BOARD_VIEW: View = { x: 0, y: 0, zoom: 50 }
export const DEFAULT_CAMERA: Camera = { position: [5, 5, 5], target: [0, 0, 0] }

export const newId = () => crypto.randomUUID()

export const newBoard = (id: string, name = 'My board'): Board => ({
  format: BOARD_FORMAT, version: BOARD_VERSION, id,
  settings: { name, gridStep: 1 },
  view: DEFAULT_BOARD_VIEW,
  frames: [],
})

/** A frame with the base vectors of its parent. Its code follows from the rest. */
export function newFrame(parts: Pick<Frame, 'id' | 'parentId' | 'mode' | 'origin' | 'bounds'>): Frame {
  const frame: Frame = {
    ...parts,
    basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
    gridStep: 1,
    view: { x: 0, y: 0, zoom: 1 },
    camera: DEFAULT_CAMERA,
    code: '',
    parameters: [],
  }
  return { ...frame, code: newFrameCode(frame) }
}
