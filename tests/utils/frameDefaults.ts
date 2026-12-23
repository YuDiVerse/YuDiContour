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
