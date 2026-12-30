import { onStep } from './inputs'
import type { Board, Frame } from './schema'

/** A lesson leads through a board in steps. A step only changes what the user can change too: sliders and views. */

/** The slider that has the number of the step, from 1, so that the code can draw more in later steps. */
export const STEP_SLIDER = 'step'

/**
 * The sliders of a frame that the user sees. In a lesson these are not the number of the step and not what the step hides,
 * and sliders with the same name in several of the frames on the screen are one, which moves all of them.
 */
export function freeSliders(lesson: Board['lesson'], shown: readonly Frame[], frame: Frame): Frame['parameters'] {
  if (!lesson) return frame.parameters
  const before = new Set([STEP_SLIDER, ...(lesson.steps[lesson.at].hidden ?? []), ...shown.slice(0, shown.indexOf(frame)).flatMap(({ parameters }) => parameters.map(({ name }) => name))])
  return frame.parameters.filter(({ name }) => !before.has(name))
}

const inRange = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** The board as a step shows it. What the step does not name stays as it is. */
export function atStep(board: Board, index: number): Board {
  const step = board.lesson?.steps[index]
  if (!board.lesson || !step) return board
  const values = new Map(Object.entries({ ...step.sliders, [STEP_SLIDER]: index + 1 }))
  return {
    ...board,
    lesson: { ...board.lesson, at: index },
    frames: board.frames.map(frame => ({
      ...frame,
      parameters: frame.parameters.map(one => (values.has(one.name) ? { ...one, value: inRange(values.get(one.name)!, one.min, one.max) } : one)),
      ...(frame.mode === '2d' && step.view && { view: step.view }),
      ...(frame.mode === '3d' && step.camera && { camera: step.camera }),
    })),
  }
}

const mix = (from: number, to: number, part: number) => from + part * (to - from)
const mixAll = <T extends readonly number[]>(from: T, to: T, part: number) => from.map((value, index) => mix(value, to[index], part)) as unknown as T

/** A board on the way from one step to the next one, which has the same frames. The number of the step changes at once. */
export function betweenSteps(from: Board, to: Board, part: number): Board {
  return {
    ...to,
    frames: to.frames.map((frame, index) => {
      const { parameters, view, camera } = from.frames[index]
      return {
        ...frame,
        parameters: frame.parameters.map((one, at) => (one.name === STEP_SLIDER || one.value === parameters[at].value ? one : { ...one, value: onStep(one, mix(parameters[at].value, one.value, part)) })),
        // A zoom is even when it grows by the same factor
        view: { x: mix(view.x, frame.view.x, part), y: mix(view.y, frame.view.y, part), zoom: Math.exp(mix(Math.log(view.zoom), Math.log(frame.view.zoom), part)) },
        camera: { ...frame.camera, position: mixAll(camera.position, frame.camera.position, part), target: mixAll(camera.target, frame.camera.target, part) },
      }
    }),
  }
}
