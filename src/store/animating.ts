import { create } from 'zustand'
import { anglesOf, hasGround } from '../core/board/coordinates'
import { numbersOf } from '../core/board/bounds'
import { placed, type Film } from '../core/board/film'
import { handlesIn, withHandleAt } from '../core/board/grab'
import { coordinatesOf, placeOf } from '../core/board/ground'
import { drawnOf, type Scene, type SceneObject } from '../core/board/scene'
import type { Frame } from '../core/board/schema'
import { lastPlay, textsIn, waysFor, withChange, withName, withoutStep, writeMotion, type Motion, type Named, type Way, type Written } from '../core/code/animating'
import { firstLineOf } from '../core/code/describe'
import { coordinateText } from '../core/code/placing'
import { movedBy, STAYS } from '../core/math/place'
import type { Vec, Vec3 } from '../core/math/vec'
import { dismiss, dispatch, notify, runByUser } from './actions'
import { cancelBuilding } from './building'
import { usePlaying } from './clock'
import { pick, takeOver, type Drag } from './dragging'
import { indexOf, useMoving, type Picked } from './moving'
import { play } from './playing'
import { nextColour } from './preferences'
import { hasFinishedOnce, previewCode } from './runner'
import { fits, WIDE } from './screen'
import { coordinatesHere } from './shown'
import { findFrame, useApp } from './state'
import { mayChange, setDrawing, useUi } from './ui'

/**
 * The form that animates one thing. The user says where it goes, by hand or with numbers, and the board plays that at once.
 * As with the other forms, nothing of the board changes before the user adds it, and then it is one step of undo.
 */

interface Animating {
  frameId: string
  /** The code of the frame when the form opened. */
  code: string
  /** The line that draws it there. */
  line: number
  named: Named
  ways: readonly Way[]
  /** Its objects before this change. */
  before: readonly SceneObject[]
  motion: Motion
  /** The animation that the frame had already. */
  film: Film | undefined
}

export const useAnimating = create<{ animating: Animating | null }>(() => ({ animating: null }))
const now = () => useAnimating.getState().animating

/** The previews have no sliders of their own. Always the same list, so that the same code does not run again. */
const NONE: readonly never[] = []

const frameOf = ({ frameId }: Animating): Frame | undefined => findFrame(useApp.getState(), frameId)
/** The objects of a line of the code, also those that an animation has turned into others. */
const objectsOf = (scene: Scene, line: number): SceneObject[] => drawnOf(scene).filter(one => firstLineOf(one) === line)

export const writtenBy = ({ motion, named }: Animating, frame: Frame): Written =>
  writeMotion(motion, named, frame, frame.parameters.map(({ name }) => name))

const codeOf = ({ named, motion }: Animating, written: Written): string | null => (written.change === null ? null : withChange(named.code, written, motion.isTogether))

/** The numbers that the form begins with: where the thing is now, or no way at all. */
const startOf = (way: Way, [first]: readonly SceneObject[], frame: Frame): string[] => {
  const { mode } = frame
  const coordinates = coordinatesHere(useApp.getState(), frame, null)
  const zeros = mode === '2d' ? ['0', '0'] : ['0', '0', '0']
  if (way !== 'to') return zeros
  const at = codeNumbersOf(first, coordinates)
  return at ? inForm(at, coordinates) : zeros
}
/** An arrow counts from its start, in the coordinates of the code. */
function codeNumbersOf(object: SceneObject, coordinates: Frame['coordinates']): readonly number[] | null {
  if (object.type !== 'vector') {
    const at = numbersOf(object)
    return at && coordinatesOf(coordinates, at as Vec)
  }
  const [start, end] = [coordinatesOf(coordinates, object.start), coordinatesOf(coordinates, object.end)]
  return start && end && end.map((value, axis) => value - (start[axis] ?? 0))
}
const inForm = (numbers: readonly number[], coordinates: Frame['coordinates']) => {
  const angles = coordinates ? anglesOf(coordinates) : []
  return numbers.map((value, axis) => coordinateText(value, angles.includes(axis)))
}

/** Opens the form for what a line of the code draws. Says why when that is not possible. */
export function startAnimating(frameId: string, line: number): void {
  if (!mayChange()) return
  cancelBuilding()
  setDrawing(false)
  useUi.setState({ form: null })
  const state = useApp.getState()
  const frame = findFrame(state, frameId)
  if (!frame) return
  const refuse = (text: string) => notify({ key: 'change', kind: 'error', text })
  const before = objectsOf(state.scenes[frameId] ?? [], line)
  if (state.drawnBy[frameId] !== frame.code || before.length === 0) return refuse('The code has changed since this picture. Run it first, and then animate this.')
  const named = withName(frame.code, line, before[0].type, frame.parameters.map(({ name }) => name))
  if ('why' in named) return refuse(named.why)
  dismiss('change')
  const [first] = before
  const place = 'isPlayed' in first && first.isPlayed && (first.type === 'text' || first.type === 'formula') ? codeNumbersOf(first, coordinatesHere(state, frame, null)) : null
  const ways = waysFor(before, named.call, frame)
  const [way] = ways
  const motion: Motion = {
    way, numbers: startOf(way, before, frame), angle: '90', axis: 'z', factor: '2', color: nextColour(before.length), into: textsIn(named.call, frame) ?? [], time: '1', ease: 'smooth', isTogether: false,
  }
  takeOver(dragToEnd)
  useAnimating.setState({ animating: { frameId, code: frame.code, line, named: { ...named, ...(place && { place }) }, ways, before, motion, film: state.films[frameId] } })
  useUi.setState({ form: 'animate', isAsking: !fits(WIDE, true) && isDragged(way) && hasGround(coordinatesHere(state, frame, null)) })
  takeInHand()
}

const isDragged = (way: Way) => way === 'to' || way === 'move'

/** So that one sees where one can take hold of it. */
function takeInHand(): void {
  const animating = now()
  if (!animating) return
  const scene = useApp.getState().scenes[animating.frameId] ?? []
  const [first] = objectsOf(scene, lineIn(animating))
  if (!first) return
  const handle = animating.before.length === 1 ? handlesIn(first)[0]?.handle ?? null : null
  pick(animating.frameId, scene, { index: scene.indexOf(first), handle })
}

/** The line that draws it in the picture that is there now, which can be the one before the form. */
const lineIn = ({ frameId, code, line, named }: Animating): number => (useApp.getState().drawnBy[frameId] === code ? line : named.line)

export function changeMotion(parts: Partial<Motion>, isDraft = false): void {
  const animating = now()
  const frame = animating && frameOf(animating)
  if (!animating || !frame) return
  const isOther = parts.way !== undefined && parts.way !== animating.motion.way
  const motion: Motion = { ...animating.motion, ...(isOther && { numbers: startOf(parts.way!, animating.before, frame) }), ...parts }
  const next = { ...animating, motion }
  useAnimating.setState({ animating: next })
  const code = codeOf(next, writtenBy(next, frame))
  if (!hasEffect(next, frame)) previewCode(frame.id, null)
  // While something is wrong, the last picture stays
  else if (code !== null) previewCode(frame.id, { code, sliders: NONE, isDraft })
}

/** Nothing moves as long as the user has not said where to. */
export function hasEffect({ motion, named, before }: Animating, frame: Frame): boolean {
  if (isDragged(motion.way)) return motion.numbers.some((text, axis) => text.trim() !== startOf(motion.way, before, frame)[axis])
  return motion.way !== 'become' || motion.into.some((text, index) => text !== textsIn(named.call, frame)?.[index])
}

export const showForm = (): void => useUi.setState({ isAsking: false })

/** Whether the code has a last step that this can go together with. */
export const canJoin = ({ named }: Animating): boolean => lastPlay(named.code) !== null

export function finishAnimating(): boolean {
  const animating = now()
  const frame = animating && frameOf(animating)
  const code = frame && codeOf(animating, writtenBy(animating, frame))
  if (!frame || !code || !hasEffect(animating, frame)) return false
  if (!dispatch({ type: 'setCode', id: frame.id, code })) return false
  close()
  const added = findFrame(useApp.getState(), frame.id)
  if (added && !hasFinishedOnce(added)) runByUser(frame.id)
  return true
}

/** Takes a step of the animation out of the code, and the form begins again with what is there then. */
export function removeStep(line: number): void {
  const animating = now()
  const frame = animating && frameOf(animating)
  const code = frame && withoutStep(frame.code, line)
  if (!frame) return
  if (code == null) return notify({ key: 'change', kind: 'error', text: 'Only the code can delete this step. Its line does more than play it, or something else needs it.' })
  close()
  if (dispatch({ type: 'setCode', id: frame.id, code })) runByUser(frame.id)
}

/** Closes the form, and the board is as before. */
export function close(): void {
  const animating = now()
  if (!animating) return
  useAnimating.setState({ animating: null })
  takeOver(null)
  if (useUi.getState().form === 'animate') useUi.setState({ form: null })
  useUi.setState({ isAsking: false })
  useMoving.setState({ held: null })
  previewCode(animating.frameId, null)
}

// By hand

/** How the thing in hand gets to its end. The code gets the numbers when the pointer lets go. */
function dragToEnd(picked: Picked, scene: Scene): Drag | { why: string } {
  const animating = now()!
  const frame = frameOf(animating)
  const object = scene[indexOf(scene, picked)] as SceneObject | undefined
  const mine = objectsOf(scene, lineIn(animating))
  const which = object ? mine.indexOf(object as typeof mine[number]) : -1
  const from = animating.before[which] as SceneObject | undefined
  if (!frame || !object || !from || picked.frameId !== animating.frameId) return { why: 'The form is open for another thing. Close it to move this.' }
  const coordinates = coordinatesHere(useApp.getState(), frame)
  if (!hasGround(coordinates)) return { why: 'This frame has coordinates of its own, so write the numbers into the form.' }
  const { handle } = picked
  const { ways, motion } = animating
  const way: Way = ways.includes('to') && (object.type !== 'vector' || handle?.part === 'tip') ? 'to' : 'move'
  if (!ways.includes(way)) return { why: object.type === 'vector' ? 'With these axes only the tip can go to another point.' : 'With these axes this has to stay where it is.' }

  const zeros = frame.mode === '2d' ? [0, 0] : [0, 0, 0]
  const placeIn = (one: SceneObject): readonly number[] | null => {
    const place = handle && handlesIn(one).find(({ handle: { part, index } }) => part === handle.part && index === handle.index)
    return place ? coordinatesOf(coordinates, place.at) : null
  }
  const written = motion.way === 'move' ? motion.numbers.map(Number) : zeros
  /** Without a point to take hold of, the numbers say how far it is from its place. */
  const base = placeIn(from) ?? zeros
  const at = placeIn(object) ?? (written.every(Number.isFinite) ? written : zeros)
  const start = from.type === 'vector' ? coordinatesOf(coordinates, from.start) : null

  let last: readonly number[] | null = null
  const drag: Drag = {
    at,
    to(target) {
      last = target
      const by = target.map((value, axis) => value - (base[axis] ?? 0))
      const shown = way === 'to' && handle ? withHandleAt(from, handle, placeOf(coordinates, target)) : placed(from, movedBy([by[0], by[1], by[2] ?? 0] as Vec3, STAYS))
      useMoving.setState({ isMoving: true, ...(mine.length === 1 && { held: { frameId: frame.id, object: shown, instead: picked, waits: null } }) })
      // Many objects of one call move together, and only their code knows how
      if (mine.length > 1) changeMotion({ way, numbers: inForm(by, coordinates) }, true)
      return target
    },
    end() {
      if (!last) return drag.cancel()
      const numbers = last.map((value, axis) => value - ((way === 'move' ? base : start)?.[axis] ?? 0))
      useMoving.setState({ isMoving: false })
      showForm()
      changeMotion({ way, numbers: inForm(numbers, coordinates) })
      if (useApp.getState().preview?.status !== 'working') useMoving.setState({ held: null })
    },
    cancel() { useMoving.setState({ isMoving: false, held: null }) },
  }
  return drag
}

// What happens around it

useUi.subscribe(({ form }) => { if (form !== 'animate') close() })

useApp.subscribe((state, before) => {
  const animating = now()
  if (!animating) return
  // Undo, another board and another tab can change or take what the form is about
  if (state.history !== before.history && findFrame(state, animating.frameId)?.code !== animating.code) return close()
  const { preview } = state
  if (preview === before.preview || preview?.id !== animating.frameId || preview.status === 'working' || useMoving.getState().isMoving) return
  useMoving.setState({ held: null })
  if (preview.status === 'failed') return takeInHand()
  // The last step is the one that the user makes now
  const step = state.films[animating.frameId]?.timeline.steps.at(-1)
  if (!step) return
  usePlaying.setState({ time: step.from })
  play(1)
})

usePlaying.subscribe(({ time }, before) => { if (time === null && before.time !== null && !useMoving.getState().picked) takeInHand() })
