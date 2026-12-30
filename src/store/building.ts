import { create } from 'zustand'
import { newId, newParameter, nextFrameName } from '../core/board/create'
import { placedFrame } from '../core/board/layout'
import { LIMITS, UNIT_PIXELS } from '../core/board/limits'
import { placedNewFrame } from '../core/board/place'
import { drawnOf } from '../core/board/scene'
import type { Frame, Mode, Parameter, View } from '../core/board/schema'
import { problemWithSlider } from '../core/board/sliderProblem'
import { cameraFor, rootOf, spaceOf } from '../core/board/space'
import { USUAL_SIZE } from '../core/board/text'
import { clicksOf, modesFor, readForm, startForm, wayOf, writeForm, type BuilderName, type Form, type Written } from '../core/code/builders'
import { appendLine, lineOf, replaceLine, splitName } from '../core/code/call'
import type { Size } from '../core/math/camera'
import type { Vec3 } from '../core/math/vec'
import { areaSize, freeSize, toFree } from './area'
import { dismiss, dispatch, endTrial, notify, runByUser, select, setForm, startTrial } from './actions'
import { layoutIn } from './layout'
import { flyTo, showFrame } from './looking'
import { nextColour, upAxis } from './preferences'
import { hasFinishedOnce, previewCode } from './runner'
import { atMoment } from './shown'
import { currentBoard, findFrame, useApp, type AppState } from './state'
import { mayChange, setDrawing, showList, useUi } from './ui'

/**
 * The form that is open, and the frame that shows what it would draw. Nothing of the board changes until
 * the user adds it, and then it is one step of undo.
 */

export interface Building {
  form: Form
  /** The frame that gets the line. It is a trial frame when the user wants a new one. */
  frameId: string
  isNewFrame: boolean
  /** The line that the form changes. Null: it adds one. */
  line: number | null
  /** Sliders that the user made for a name in a formula. */
  sliders: readonly Parameter[]
  /** The user puts it into the picture with clicks. Null: the form has the numbers. */
  placing: Placing | null
}

export interface Placing {
  /** What the clicks have said, in the coordinates of the frame. */
  set: readonly (readonly number[])[]
  /** The place under the pointer, and the frame that it is in. */
  next: { frameId: string; at: readonly number[] } | null
  /** The form without the place under the pointer. It is there again when the pointer leaves the frame. */
  plain?: Form
}

export const useBuilding = create<{ building: Building | null }>(() => ({ building: null }))
const now = () => useBuilding.getState().building

/** What the user looked at before a new frame moved the board. */
let left: { view: View; size: Size; maximized: AppState['maximized'] } | null = null

/** Goes back there, as soon as the closed form has given its room back. */
function goBack({ view, size, maximized }: NonNullable<typeof left>): void {
  const { id } = currentBoard()
  globalThis.requestAnimationFrame?.(() => requestAnimationFrame(() => {
    const { width, height } = areaSize()
    if (now() || currentBoard().id !== id || width !== size.width || height !== size.height) return
    if (maximized && findFrame(useApp.getState(), maximized.id)) useApp.setState({ maximized, selectedId: maximized.id })
    flyTo(view)
  }))
}

/** The frames that can show the form. Code from a file does not run before the user looked at it. */
export const targetsOf = ({ history, foreignIds, trialId }: AppState, form: Pick<Form, 'builder' | 'way'>): Frame[] =>
  history.board.frames.filter(({ id, mode }) => id !== trialId && !foreignIds.has(id) && modesFor(form).includes(mode))

export const frameOf = (state: AppState, { frameId }: Building): Frame | undefined => findFrame(state, frameId)
export const slidersIn = (frame: Frame, { sliders }: Building): readonly Parameter[] => (sliders.length > 0 ? [...frame.parameters, ...sliders] : frame.parameters)

export function writtenBy(building: Building, frame: Frame): Written {
  return writeForm(building.form, frame, slidersIn(frame, building).map(({ name }) => name))
}

/** The code of the frame with the line of the form. */
function contentOf(building: Building, frame: Frame): { code: string; parameters: Parameter[] } | null {
  const { line } = writtenBy(building, frame)
  if (line === null) return null
  return {
    code: building.line === null ? appendLine(frame.code, line) : replaceLine(frame.code, building.line, splitName(lineOf(frame.code, building.line) ?? '')[0] + line),
    parameters: [...slidersIn(frame, building)],
  }
}

export function setBuilding(building: Building): void {
  const before = now()
  useBuilding.setState({ building })
  dismiss('change')
  // Python is not needed for what the pointer moves, and what the form has drawn until now goes
  if (building.placing) {
    if (before && !before.placing) previewCode(before.frameId, null)
    return
  }
  const frame = frameOf(useApp.getState(), building)
  if (!frame) return
  // While something is wrong, the last picture stays
  const content = contentOf(building, frame)
  if (content) previewCode(frame.id, { code: content.code, sliders: building.sliders })
}

function tryNewFrame(mode: Mode): string | null {
  const { frames, view } = currentBoard()
  if (frames.length >= LIMITS.frames) {
    notify({ key: 'change', kind: 'error', text: `A board can have up to ${LIMITS.frames} frames.` })
    return null
  }
  const frame = { ...placedNewFrame(frames, toFree(view), freeSize(), { id: newId(), mode }), name: nextFrameName(frames) }
  startTrial(frame)
  showFrame(frame.id)
  return frame.id
}

/** Opens a form for something new. It goes into the selected frame when that can show it, and otherwise into a new one. */
export function startBuilding(builder: BuilderName): void {
  if (!mayChange()) return
  // After another tool, the user still wants to go back to what was there before the first one
  const earlier = now()?.isNewFrame ? left : null
  cancelBuilding()
  if (earlier?.maximized && findFrame(useApp.getState(), earlier.maximized.id)) useApp.setState({ maximized: earlier.maximized, selectedId: earlier.maximized.id })
  const state = useApp.getState()
  const count = state.history.board.frames.reduce((sum, { id }) => sum + drawnOf(state.scenes[id] ?? []).length, 0)
  const color = nextColour(count)
  const selected = targetsOf(state, startForm(builder, color)).find(({ id }) => id === (state.maximized?.id ?? state.selectedId))
  const form = startForm(builder, color, undefined, selected)
  left = earlier ?? { view: state.history.board.view, size: areaSize(), maximized: state.maximized }
  const frameId = selected?.id ?? tryNewFrame(modesFor(form)[0])
  if (frameId === null) return
  open({ form: wayOf(form).isText ? { ...form, values: { ...form.values, size: sizeOnScreen(frameId) } } : form, frameId, isNewFrame: !selected, line: null, sliders: [], placing: startPlacing(form, frameId) })
  if (selected) showFrame(selected.id)
}

/** What the clicks say that put the object of this form into its frame. */
export function clicksIn(form: Form, frameId: string): readonly string[] {
  const frame = findFrame(useApp.getState(), frameId)
  return frame ? clicksOf(form, frame) : []
}

const startPlacing = (form: Form, frameId: string): Placing | null => (clicksIn(form, frameId).length > 0 ? { set: [], next: null } : null)

/** What the next click says, such as `where the vector starts`. */
export const nextClick = ({ form, frameId, placing }: Building): string | null => (placing && clicksIn(form, frameId)[placing.set.length]) ?? null

/** The user does not want to put it down. The form has the numbers from then on. */
export function typeNumbers(): void {
  const building = now()
  if (building?.placing) setBuilding({ ...building, placing: null })
}

/** Takes the last click back. False when there was none. */
export function takeBack(): boolean {
  const building = now()
  if (!building?.placing || building.placing.set.length === 0) return false
  setBuilding({ ...building, placing: { set: building.placing.set.slice(0, -1), next: null } })
  return true
}

/** A new text is as large as usual on the screen, also in a frame that is zoomed far out. Empty when it is that anyway. */
function sizeOnScreen(id: string): string {
  const state = atMoment(useApp.getState())
  const { frames } = state.history.board
  const frame = findFrame(state, id)
  const root = rootOf(frames, frame)
  const placed = placedFrame(layoutIn(state, state.maximized ? 'maximized' : 'board', areaSize()), root?.id ?? id)
  if (!frame || !placed) return ''
  const { min, max } = placed.box
  const zoom = root
    ? (cameraFor(root.camera, upAxis(), { width: max[0] - min[0], height: max[1] - min[1] }).pixelsAt(root.camera.target as Vec3) * spaceOf(frames, root).find(one => one.frame.id === id)!.zoom) / UNIT_PIXELS
    : placed.zoom
  return zoom > 0.6 && zoom < 1.8 ? '' : String(Number((USUAL_SIZE / zoom).toPrecision(2)))
}

function open(building: Building) {
  setDrawing(false)
  useUi.setState({ form: null })
  setBuilding(building)
}

/** Opens the form for a line of code, or asks for a board that can be changed. False when a form cannot change this line. */
export function editLine(frame: Frame, line: number): boolean {
  const form = readForm(splitName(lineOf(frame.code, line) ?? '')[1], frame)
  if (!form || !modesFor(form).includes(frame.mode)) return false
  if (!mayChange()) return true
  cancelBuilding()
  select(frame.id)
  open({ form, frameId: frame.id, isNewFrame: false, line, sliders: [], placing: null })
  return true
}

/** Another way of the same tool, which can ask for other clicks. */
export function chooseWay(form: Form): void {
  changeForm(form)
  const building = now()
  if (building?.line === null) setBuilding({ ...building, placing: startPlacing(form, building.frameId) })
}

/** The user typed. A way that this frame cannot show gets a new one. */
export function changeForm(form: Form): void {
  const building = now()
  const frame = building && frameOf(useApp.getState(), building)
  if (!building || !frame) return
  if (modesFor(form).includes(frame.mode)) return setBuilding({ ...building, form, placing: null })
  const frameId = leaveFrame(building) ? tryNewFrame(modesFor(form)[0]) : null
  if (frameId === null) return stop()
  setBuilding({ ...building, form, frameId, isNewFrame: true, placing: null })
}

/** Takes the preview away from the frame. */
function leaveFrame({ frameId, isNewFrame }: Building): boolean {
  previewCode(frameId, null)
  if (isNewFrame) endTrial(null)
  return true
}

/** `target` is the id of a frame, or the mode of a new one. */
export function chooseTarget(target: { id: string } | { mode: Mode }): void {
  const building = now()
  if (!building) return
  leaveFrame(building)
  const before = frameOf(useApp.getState(), building)
  const frameId = 'id' in target ? target.id : tryNewFrame(target.mode)
  if (frameId === null) return stop()
  const frame = findFrame(useApp.getState(), frameId)
  // Numbers and formulas mean something else there, so it begins with an example that fits
  const { form } = building
  const isOther = building.line === null && before?.coordinates?.type !== frame?.coordinates?.type
  const next = isOther ? { ...startForm(form.builder, nextColour(0), form.way, frame), color: form.color } : form
  setBuilding({ ...building, form: next, placing: building.placing && startPlacing(next, frameId), frameId, isNewFrame: 'mode' in target, sliders: 'mode' in target ? building.sliders : withoutTaken(building.sliders, frameId) })
  select(frameId)
  showFrame(frameId)
}

/** The other frame can have a slider with this name already. */
const withoutTaken = (sliders: readonly Parameter[], id: string) => {
  const names = new Set(findFrame(useApp.getState(), id)?.parameters.map(({ name }) => name))
  return sliders.filter(({ name }) => !names.has(name))
}

/** Makes a slider for each of these names, or says why one of them is not possible. */
export function addSliders(names: readonly string[]): void {
  const building = now()
  const frame = building && frameOf(useApp.getState(), building)
  if (!building || !frame) return
  const sliders = [...building.sliders]
  for (const name of names) {
    const slider = newParameter(name)
    const problem = problemWithSlider(slider, [...frame.parameters, ...sliders])
    if (problem) return notify({ key: 'change', kind: 'error', text: `${name} cannot be a slider. ${problem}` })
    sliders.push(slider)
  }
  setBuilding({ ...building, sliders })
}

const stop = () => useBuilding.setState({ building: null })

/** Closes the form, and the board is as before. */
export function cancelBuilding(): void {
  const building = now()
  if (!building) return
  stop()
  dismiss('change')
  leaveFrame(building)
  if (building.isNewFrame && left) goBack(left)
}

const isAnimating = () => useUi.getState().form === 'animate'
setForm({
  isOpen: () => now() !== null || isAnimating(),
  close() {
    cancelBuilding()
    if (isAnimating()) useUi.setState({ form: null })
  },
})

/** Adds what the form shows. False while something in it is wrong. Then it stays open, and the user is told why. */
export function finishBuilding(): boolean {
  const building = now()
  const frame = building && frameOf(useApp.getState(), building)
  const content = frame && contentOf(building, frame)
  if (!building || !frame || !content) return false
  if (!(building.isNewFrame ? endTrial(content) : dispatch({ type: 'setContent', id: frame.id, ...content }))) return false
  stop()
  previewCode(frame.id, null)
  // Python can still be loading, and then nothing has run yet
  const added = findFrame(useApp.getState(), frame.id)
  if (added && !hasFinishedOnce(added)) runByUser(frame.id)
  showList()
  return true
}

/** Undo, another board and deleting can take the frame away, and then there is nothing to build in. */
useApp.subscribe((state, before) => {
  const building = now()
  if (building && state.history.board !== before.history.board && !frameOf(state, building)) {
    stop()
    previewCode(building.frameId, null)
  }
})
