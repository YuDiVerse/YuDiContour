import type { CoordinateFrame } from '../../src/types'

/** The parts of a frame that most tests do not care about. Spread it first, then set the rest. */
export const FRAME_DEFAULTS: Pick<
  CoordinateFrame,
  | 'frameType'
  | 'vectors'
  | 'functions'
  | 'parametricPlots'
  | 'implicitPlots'
  | 'surfacePlots'
  | 'implicitSurfaces3D'
  | 'determinantFills'
  | 'formulas'
> = {
  frameType: '2d',
  vectors: [],
  functions: [],
  parametricPlots: [],
  implicitPlots: [],
  surfacePlots: [],
  implicitSurfaces3D: [],
  determinantFills: [],
  formulas: [],
}

/** A complete 2D frame in the middle of the board, with the given parts changed. */
export const makeFrame = (id: string, parts: Partial<CoordinateFrame> = {}): CoordinateFrame => ({
  ...FRAME_DEFAULTS,
  id,
  origin: [0, 0],
  baseI: [1, 0],
  baseJ: [0, 1],
  bounds: { x: -5, y: -5, width: 10, height: 10 },
  viewport: { x: 0, y: 0, zoom: 1, gridStep: 1 },
  mode: '2d',
  code: '',
  parentFrameId: null,
  childFrameIds: [],
  ...parts,
})
