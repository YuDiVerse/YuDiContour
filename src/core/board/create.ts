import { UNIT_PIXELS } from './limits'
import { BOARD_FORMAT, BOARD_VERSION, type Board, type Camera, type Frame, type Parameter, type View } from './schema'

export const DEFAULT_BOARD_VIEW: View = { x: 0, y: 0, zoom: UNIT_PIXELS }
/** x comes to the viewer, y points to the right, and a range from -5 to 5 fits into the picture. */
export const DEFAULT_CAMERA: Camera = { position: [12, 7, 8], target: [0, 0, 0] }

export const newId = () => crypto.randomUUID()

export const newBoard = (id: string, name = 'My board'): Board => ({
  format: BOARD_FORMAT, version: BOARD_VERSION, id,
  settings: { name, gridStep: 1 },
  view: DEFAULT_BOARD_VIEW,
  frames: [],
})

/** A frame with the base vectors of its parent, unless it gets others. */
export function newFrame(parts: Pick<Frame, 'id' | 'parentId' | 'mode' | 'origin' | 'bounds'> & Partial<Frame>): Frame {
  return {
    basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
    gridStep: 1,
    view: { x: 0, y: 0, zoom: 1 },
    camera: DEFAULT_CAMERA,
    code: '',
    parameters: [],
    ...parts,
  }
}

/** The usual range of a slider. It gets larger when the value needs that. */
export const newParameter = (name: string, value = 1): Parameter =>
  ({ name, value, min: Math.min(-5, value), max: Math.max(5, value), step: 0.1 })

/** "Frame 1", "Frame 2" and so on: the first one that no frame has. */
export function nextFrameName(frames: readonly Frame[]): string {
  const names = new Set(frames.map(({ name }) => name))
  let number = 1
  while (names.has(`Frame ${number}`)) number++
  return `Frame ${number}`
}
