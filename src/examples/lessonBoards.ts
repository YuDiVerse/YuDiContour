import { DEFAULT_CAMERA, newBoard, newFrame, newId } from '../core/board/create'
import { atStep, STEP_SLIDER } from '../core/board/lesson'
import { withRanges, type Range } from '../core/board/place'
import type { Board, Camera, Coordinates, LessonStep, Mode, Parameter } from '../core/board/schema'
import { ALGEBRA } from './lessonsAlgebra'
import { CALCULUS } from './lessonsCalculus'
import { COORDINATES } from './lessonsCoordinates'
import { DATA_SCIENCE } from './lessonsDataScience'
import { GEOMETRY } from './lessonsGeometry'
import { STATISTICS } from './lessonsStatistics'
import { LESSONS } from './lessons'

/** What is in the lessons. Everything they say is a statement of maths, so check it before you change it. */

export interface LessonFrame {
  name: string
  mode: Mode
  /** The place on the board, in its units. */
  box: readonly [x: number, y: number, width: number, height: number]
  camera?: Camera
  view?: { x: number; y: number; zoom: number }
  /** What fills the frame, with another scale on each axis. In place of `view`. */
  ranges?: { x: Range; y: Range }
  sliders?: readonly Parameter[]
  coordinates?: Coordinates
  code: string
}

export interface LessonContent {
  frames: readonly LessonFrame[]
  steps: readonly LessonStep[]
}

const CONTENTS: Readonly<Record<string, LessonContent>> = { ...ALGEBRA, ...CALCULUS, ...COORDINATES, ...GEOMETRY, ...STATISTICS, ...DATA_SCIENCE }

export function lessonBoard(name: string): Board | null {
  const lesson = LESSONS.find(one => one.name === name)
  if (!lesson) return null
  const { frames, steps } = CONTENTS[name]
  const board: Board = {
    ...newBoard(newId(), lesson.title),
    frames: frames.map(({ name: title, mode, box: [x, y, width, height], camera = DEFAULT_CAMERA, view = { x: 0, y: 0, zoom: 1 }, ranges, sliders = [], coordinates, code }) => {
      const frame = newFrame({
        id: newId(), name: title, parentId: null, mode, origin: [x + width / 2, y + height / 2, 0], bounds: { x, y, width, height }, view, camera, code,
        parameters: [{ name: STEP_SLIDER, value: 1, min: 1, max: Math.max(2, steps.length), step: 1 }, ...sliders.map(one => ({ ...one }))],
        ...(coordinates && { coordinates }),
      })
      return ranges ? withRanges(frame, ranges.x, ranges.y) : frame
    }),
    lesson: { at: 0, steps: steps.map(step => ({ ...step })) },
  }
  return atStep(board, 0)
}
