import { create } from 'zustand'
import type { Handle } from '../core/board/grab'
import type { Scene, SceneObject } from '../core/board/scene'
import { useBuilding } from './building'
import { findFrame, useApp } from './state'
import { useUi } from './ui'

/**
 * The object that the user has in hand, and what it looks like while the pointer moves it. `dragging.ts` moves it, and its code
 * comes after the first picture.
 */

/** An object of a scene. Its place there can change with every run, and its line cannot while the pointer moves it. */
export interface Picked {
  frameId: string
  line: number | undefined
  type: SceneObject['type']
  /** Which one of those with this line and type. */
  which: number
  handle: Handle | null
}

/** An object that is drawn instead of one of the scene, or beside it. */
interface Held {
  frameId: string
  object: SceneObject
  /** Lines down to the floor, in space. */
  beside?: readonly SceneObject[]
  /** Null: the scene does not have it yet. */
  instead: Picked | null
  /** After the end: it stays until this code has drawn a scene. */
  waits: { code: string; scene: Scene | undefined } | null
}

export interface Moving {
  picked: Picked | null
  held: Held | null
  /** The pointer or the keys move it now. */
  isMoving: boolean
  /** In space it moves up and down, and with Shift in the plane of the floor. Otherwise it is the other way round. */
  isUp: boolean
  /** The values that sliders have meanwhile. */
  sliders: { frameId: string; values: Readonly<Record<string, number>> } | null
  /** Why it cannot be moved, and where one can change it. */
  note: { text: string; frameId: string; line: number | null } | null
  /** What the keys do with it. A quiet text is only for who cannot see the picture. */
  says: { text: string; isQuiet: boolean } | null
}

const NOTHING: Moving = { picked: null, held: null, isMoving: false, isUp: false, sliders: null, note: null, says: null }
export const useMoving = create<Moving>(() => NOTHING)
const { getState, setState } = useMoving

const isSame = (picked: Picked) => (object: SceneObject) => object.line === picked.line && object.type === picked.type

/** The place of an object in a scene, or -1. */
export function indexOf(scene: Scene, picked: Picked): number {
  let which = 0
  return scene.findIndex(object => isSame(picked)(object) && which++ === picked.which)
}

export const forget = (): void => { if (getState().picked || getState().note) setState({ picked: null, note: null, says: null, isUp: false }) }

/** Shows an object that the code of a frame draws from now on, until its scene has it. */
export const holdNew = (frameId: string, object: SceneObject, code: string): void =>
  setState({ held: { frameId, object, instead: null, waits: { code, scene: useApp.getState().scenes[frameId] } } })

/** The scene of a frame with the object in hand where it is now. A new one is not in it. */
export function sceneNow(frameId: string): Scene {
  const scene = useApp.getState().scenes[frameId] ?? []
  const { held } = getState()
  const index = held?.instead && held.frameId === frameId ? indexOf(scene, held.instead) : -1
  return index < 0 ? scene : [...scene.slice(0, index), held!.object, ...scene.slice(index + 1)]
}

/** The scenes with what the pointer moves. */
export function shownScenes(scenes: Readonly<Record<string, Scene>>, { held }: Pick<Moving, 'held'>, pale: { frameId: string; objects: readonly SceneObject[] } | null): Readonly<Record<string, Scene>> {
  if (!held && !pale) return scenes
  const shown = { ...scenes }
  if (held) {
    const scene = shown[held.frameId] ?? []
    const index = held.instead ? indexOf(scene, held.instead) : scene.length
    if (index >= 0) shown[held.frameId] = [...scene.slice(0, index), held.object, ...scene.slice(index + 1), ...(held.beside ?? [])]
  }
  if (pale) shown[pale.frameId] = [...(shown[pale.frameId] ?? []), ...pale.objects]
  return shown
}

useApp.subscribe((state, before) => {
  const { held, picked, isMoving } = getState()
  if (held?.waits) {
    const { frameId, waits: { code, scene } } = held
    const run = state.runs[frameId]?.status
    // The scene of the new code is there, or there will be none
    if (findFrame(state, frameId)?.code !== code || (state.scenes[frameId] !== scene && state.drawnBy[frameId] === code) || run === 'failed' || run === 'stopped') setState({ held: null })
  }
  if (!picked || isMoving) return
  if (state.selectedId !== picked.frameId || state.history.board.id !== before.history.board.id) return forget()
  // Another number of lines, and its own could be that of something else now
  const linesOf = (one: typeof state) => findFrame(one, picked.frameId)?.code.split('\n').length
  if (state.history !== before.history && linesOf(state) !== linesOf(before)) return forget()
  const scene = state.scenes[picked.frameId]
  if (scene !== before.scenes[picked.frameId] && indexOf(scene ?? [], picked) < 0) forget()
})

/** Nobody has it in hand any more when a new frame is drawn or a form opens. */
useUi.subscribe((state, before) => { if (state.isDrawing && !before.isDrawing) forget() })
useBuilding.subscribe(({ building }, before) => { if (building && !before.building) forget() })
