import { newFrameCode } from './frameCode'
import { BOARD_FORMAT, BOARD_VERSION, type Board, type Camera, type Frame, type View } from './schema'

export const DEFAULT_BOARD_VIEW: View = { x: 0, y: 0, zoom: 50 }
/** x comes to the viewer, y points to the right, and a range from -5 to 5 fits into the picture. */
export const DEFAULT_CAMERA: Camera = { position: [12, 7, 8], target: [0, 0, 0] }

export const newId = () => crypto.randomUUID()

export const newBoard = (id: string, name = 'My board'): Board => ({
  format: BOARD_FORMAT, version: BOARD_VERSION, id,
  settings: { name, gridStep: 1 },
  view: DEFAULT_BOARD_VIEW,
  frames: [],
})

/** A frame with the base vectors of its parent, unless it gets others. Its code follows from the rest. */
export function newFrame(parts: Pick<Frame, 'id' | 'parentId' | 'mode' | 'origin' | 'bounds'> & Partial<Pick<Frame, 'basis'>>): Frame {
  const frame: Frame = {
    basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
    gridStep: 1,
    view: { x: 0, y: 0, zoom: 1 },
    camera: DEFAULT_CAMERA,
    code: '',
    parameters: [],
    ...parts,
  }
  return { ...frame, code: newFrameCode(frame) }
}
