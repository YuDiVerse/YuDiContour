import { applyCommand, type Command } from '../board/commands'
import { systemsIn } from '../board/coordinates'
import { newFrame, newParameter, nextFrameName } from '../board/create'
import { allowedView } from '../board/history'
import { LIMITS } from '../board/limits'
import { HIDDEN_KEY } from '../board/secrets'
import { placedNewFrame } from '../board/place'
import type { Board, Camera, Coordinates, Frame, Parameter, View } from '../board/schema'
import { problemWithSlider } from '../board/sliderProblem'
import type { Size } from '../math/camera'
import { subtract, type Vec3 } from '../math/vec'
import { describeBoard, findByRef, refOf, type BoardTextOptions } from './boardText'
import type { CoordinatesInput, SliderInput, ToolRequest } from './definitions'

/** Carries out the tools that need no Python. The board that comes in is never changed. */

export interface ToolContext extends Pick<BoardTextOptions, 'facts' | 'selectedId' | 'hide'> {
  newId: () => string
  /** What the user looks at, so that a new frame is placed there. */
  view: View
  area: Size
}

export interface Applied {
  ok: boolean
  /** For the model. */
  text: string
  board: Board
  commands: Command[]
  /** The frame that is new or different, so that it has to run. */
  changedId?: string
}

type BoardRequest = Exclude<ToolRequest, { name: 'run_frame' | 'calculate' | 'read_functions' }>
type AddInput = Extract<ToolRequest, { name: 'add_frame' }>['input']

class Refused extends Error {}

function frameOf(board: Board, ref: string): Frame {
  const frame = findByRef(board.frames, ref)
  if (!frame) throw new Refused(`There is no frame "${ref}". The frames are ${board.frames.map(({ id }) => refOf(board.frames, id)).join(', ') || 'none yet'}.`)
  return frame
}

/** The model never saw the key, so with its code the user would lose it. */
function checkedCode(code: string): string {
  if (code.includes(HIDDEN_KEY)) throw new Refused('The code of this frame has a key or a password in it, which you do not get to see. Your code would delete it. Tell the user to take it out of the code first. A board never needs one.')
  return code
}

const inSpace = ([x, y, z = 0]: readonly number[]): Vec3 => [x, y, z]

function basisOf(vectors: readonly (readonly number[])[], mode: Frame['mode']): Frame['basis'] {
  if (mode === '3d' && vectors.length < 3) throw new Refused('A frame in 3D needs three base vectors.')
  return [inSpace(vectors[0]), inSpace(vectors[1]), vectors[2] ? inSpace(vectors[2]) : [0, 0, 1]]
}

function slidersOf(inputs: readonly SliderInput[]): Parameter[] {
  const sliders: Parameter[] = []
  for (const { name, value, min, max, step } of inputs) {
    const usual = newParameter(name, value)
    const slider = { ...usual, min: min ?? usual.min, max: max ?? usual.max, step: step ?? usual.step }
    const problem = problemWithSlider(slider, sliders)
    if (problem) throw new Refused(`The slider "${name}" is not possible. ${problem}`)
    sliders.push(slider)
  }
  return sliders
}

function lengthOf([from, to]: readonly number[]): number {
  if (!(to > from)) throw new Refused('A range goes from the smaller to the larger value.')
  return to - from
}

/** What each system has beside its name. The model must learn that a part of its input means nothing. */
const PARTS: Record<CoordinatesInput['system'], readonly (keyof CoordinatesInput)[]> = {
  straight: [], polar: [], cylindrical: [], spherical: [], logarithmic: ['log_axes', 'base'], own: ['formulas', 'ranges'],
}

function coordinatesOf(input: CoordinatesInput, mode: Frame['mode']): Coordinates | null {
  const { system, log_axes: axes = 'y', base = 10, bends_shapes: bends } = input
  const wrong = (Object.keys(input) as (keyof CoordinatesInput)[]).find(key => key !== 'system' && key !== 'bends_shapes' && input[key] !== undefined && !PARTS[system].includes(key))
  if (wrong) throw new Refused(`"${wrong}" has no meaning for ${system} coordinates.`)
  if (system === 'straight') return null
  if (!systemsIn(mode).includes(system)) throw new Refused(`A frame in ${mode.toUpperCase()} cannot have ${system} coordinates. It can have ${systemsIn(mode).join(', ')}.`)
  const shapes = bends && { bendsShapes: true as const }
  if (system === 'logarithmic') {
    const [least, most] = LIMITS.logarithmBase
    if (!(base >= least && base <= most)) throw new Refused(`The base of a logarithm goes from ${least} to ${most} here.`)
    return { type: system, x: axes !== 'y', y: axes !== 'x', base, ...shapes }
  }
  if (system !== 'own') return { type: system, ...shapes }
  const size = mode === '3d' ? 3 : 2
  const { formulas = [], ranges = [] } = input
  if (formulas.length !== size || ranges.length !== size) throw new Refused(`Own coordinates in ${mode.toUpperCase()} need ${size} formulas and ${size} ranges.`)
  const [x, y, z] = formulas.map(checkedCode)
  const [u, v, w] = ranges.map((range): [number, number] => {
    lengthOf(range)
    return [range[0], range[1]]
  })
  return { type: system, x, y, u, v, ...(size === 3 && { z, w }), ...shapes }
}

/** Where the ends of a range lie in the plane of the picture. Only a logarithm moves them, because the ranges of the others are places. */
function rangeInPlane(range: readonly number[] | undefined, axis: 'x' | 'y', coordinates: Frame['coordinates']) {
  if (!range || coordinates?.type !== 'logarithmic' || !coordinates[axis]) return range
  if (!(range[0] > 0)) throw new Refused(`"${axis}_range" must be larger than 0, because the ${axis} axis has a logarithm.`)
  return range.map(value => Math.log(value) / Math.log(coordinates.base))
}

/** The view of a flat frame that has both ranges in it. */
function viewFor(input: AddInput, { bounds, view, basis: [i, j], coordinates }: Frame): View {
  const [x, y] = [rangeInPlane(input.x_range, 'x', coordinates), rangeInPlane(input.y_range, 'y', coordinates)]
  if (!x && !y) return view
  // The base vectors make a parallelogram of the ranges, and the frame has room for the rectangle around it
  const [across, up] = [x ? lengthOf(x) : 0, y ? lengthOf(y) : 0]
  const [width, height] = [0, 1].map(axis => Math.abs(i[axis]) * across + Math.abs(j[axis]) * up)
  const zoom = Math.min(bounds.width / width, bounds.height / height)
  const middle = (range?: readonly number[]) => (range ? (range[0] + range[1]) / 2 : 0)
  // A little space on each side
  return allowedView({ x: middle(x), y: middle(y), zoom: 0.92 * zoom }, LIMITS.frameZoom) ?? view
}

/** The usual camera shows about five units on each side. */
function cameraFor({ x_range: x, y_range: y }: AddInput, { camera }: Frame): Camera {
  const ranges = [x, y].flatMap(range => (range && lengthOf(range) ? [range] : []))
  if (ranges.length === 0) return camera
  const middle = (range?: readonly number[]) => (range ? (range[0] + range[1]) / 2 : 0)
  const target: Vec3 = [middle(x), middle(y), 0]
  const scale = Math.max(...ranges.map(lengthOf)) / 10
  return { ...camera, target, position: camera.position.map((value, axis) => target[axis] + value * scale) as unknown as Vec3 }
}

/** In the middle of the frame around it, or where its origin shall be, and not quite half as large. */
function frameInside(outer: Frame, { mode, origin }: AddInput, id: string): Frame {
  if (outer.mode === '3d' && mode === '2d') throw new Refused('A frame inside a 3D frame is always 3D.')
  const at = inSpace(origin ?? (outer.mode === '3d' ? [0, 0, 0] : [outer.view.x, outer.view.y]))
  const [width, height] = [outer.bounds.width, outer.bounds.height].map(length => {
    const part = (0.45 * length) / outer.view.zoom
    return part >= 2 ? Math.round(part) : part
  })
  return newFrame({ id, parentId: outer.id, mode, origin: at, bounds: { x: at[0] - width / 2, y: at[1] - height / 2, width, height } })
}

function addFrame(board: Board, input: AddInput, { newId, view, area }: ToolContext): Command {
  const { mode, code, inside, sliders = [], base_vectors: vectors } = input
  if (!inside && input.origin) throw new Refused('"origin" is only for a frame inside another one. Leave it out, and a free place is found.')
  const placed = inside
    ? frameInside(frameOf(board, inside), input, newId())
    : placedNewFrame(board.frames, view, area, { id: newId(), mode })
  const coordinates = input.coordinates && coordinatesOf(input.coordinates, mode)
  const frame: Frame = {
    ...placed, name: input.name.trim() || nextFrameName(board.frames), code: checkedCode(code), parameters: slidersOf(sliders),
    ...(vectors && { basis: basisOf(vectors, mode) }), ...(coordinates && { coordinates }),
  }
  return { type: 'addFrames', frames: [{ ...frame, ...(mode === '2d' ? { view: viewFor(input, frame) } : { camera: cameraFor(input, frame) }) }] }
}

function commandsFor(board: Board, request: Exclude<BoardRequest, { name: 'read_board' }>, context: ToolContext): Command[] {
  if (request.name === 'add_frame') return [addFrame(board, request.input, context)]
  const { id, mode, origin, name: oldName } = frameOf(board, request.input.frame)
  switch (request.name) {
    case 'set_code': return [{ type: 'setCode', id, code: checkedCode(request.input.code) }]
    case 'set_sliders': return [{ type: 'setParameters', id, parameters: slidersOf(request.input.sliders) }]
    case 'change_frame': {
      const { name = oldName, mode: newMode = mode, origin: newOrigin, base_vectors: vectors, coordinates } = request.input
      const changes = { ...(name && { name }), ...(vectors && { basis: basisOf(vectors, newMode) }) }
      return [
        ...(newMode !== mode ? [{ type: 'setMode', id, mode: newMode } as const] : []),
        ...(coordinates ? [{ type: 'setCoordinates', id, coordinates: coordinatesOf(coordinates, newMode) } as const] : []),
        ...(newOrigin ? [{ type: 'moveFrame', id, by: subtract(inSpace(newOrigin), origin as Vec3) } as const] : []),
        ...(Object.keys(changes).length > 0 ? [{ type: 'changeFrame', id, changes } as const] : []),
      ]
    }
  }
}

/** The board after a tool, or why it is not possible, in words that help the model to do it right. */
export function applyTool(board: Board, request: BoardRequest, context: ToolContext): Applied {
  const refused = (text: string): Applied => ({ ok: false, text, board, commands: [] })
  try {
    if (request.name === 'read_board') {
      const { frame } = request.input
      const only = frame === undefined ? undefined : frameOf(board, frame)
      return { ok: true, text: describeBoard(board, { ...context, only }), board, commands: [] }
    }
    const commands = commandsFor(board, request, context)
    let next = board
    for (const command of commands) {
      const result = applyCommand(next, command)
      if (!result.ok) return refused(result.message)
      next = result.board
    }
    const [first] = commands
    const changedId = first?.type === 'addFrames' ? first.frames[0].id : first && 'id' in first ? first.id : undefined
    const ref = changedId === undefined ? '' : refOf(next.frames, changedId)
    const text = request.name === 'add_frame' ? `Added as frame "${ref}".` : next === board ? 'Nothing is different: it was like this already.' : `Changed frame "${ref}".`
    return { ok: true, text, board: next, commands: next === board ? [] : commands, ...(next !== board && { changedId }) }
  } catch (error) {
    if (error instanceof Refused) return refused(error.message)
    throw error
  }
}
