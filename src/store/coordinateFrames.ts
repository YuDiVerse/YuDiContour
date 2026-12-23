import type { Scene, SceneObject, SceneObjectOf } from '../core/board/scene'
import type { Frame, Mode, View } from '../core/board/schema'
import type { CameraState, CoordinateFrame, DeterminantFill, FormulaLabel, Vector } from '../types'
import type { AppState } from './state'

/**
 * The frames in the form that the old drawing code reads. Phases 5 to 7 replace that code, and then
 * this file goes away. The results are kept, so that a frame that did not change stays the same object.
 */

type Lists = Pick<CoordinateFrame, 'vectors' | 'curves' | 'meshes' | 'determinantFills' | 'formulas'>

const NOTHING: Scene = []

/** One result for each key, calculated when it is first needed. */
function remember<K extends object, V>(calculate: (key: K) => V): (key: K) => V {
  const results = new WeakMap<K, V>()
  return key => {
    if (!results.has(key)) results.set(key, calculate(key))
    return results.get(key)!
  }
}

const listsOf = remember((scene: Scene): Lists => {
  const all = <T extends SceneObject['type']>(type: T) =>
    scene.filter((object): object is SceneObjectOf<T> => object.type === type)
  const withId = <T extends object>(object: T, index: number) => ({ ...object, id: String(index) })
  return {
    curves: all('curve'),
    meshes: all('mesh'),
    vectors: all('vector').map(withId) as Vector[],
    formulas: all('formula').map(withId) as FormulaLabel[],
    determinantFills: all('determinant').map(({ vectors: [vector1, vector2, vector3], ...rest }, index) =>
      withId({ ...rest, vector1, vector2, vector3 }, index)) as DeterminantFill[],
  }
})

const cameraOf = remember(({ position, target }: Frame['camera']): CameraState =>
  // The 3D view still has y up. Phase 6 changes this
  ({ position, target, up: [0, 1, 0], fov: 75, near: 0.1, far: 1000 }))

export function toCoordinateFrame(
  frame: Frame, parentMode: Mode | null = null, scene = NOTHING, maximizedView: View | null = null
): CoordinateFrame {
  const { id, parentId, mode, origin, basis: [i, j, k], bounds, gridStep, view, camera, code } = frame
  const viewport = { ...view, gridStep, mode, camera3D: mode === '3d' ? cameraOf(camera) : undefined }
  return {
    id, bounds, mode, code,
    parentFrameId: parentId,
    frameType: mode === '2d' ? '2d' : parentMode === '3d' ? '3d' : '3d-viewport',
    origin: [origin[0], origin[1]],
    baseI: [i[0], i[1]],
    baseJ: [j[0], j[1]],
    ...(mode === '3d' && { origin3D: origin, baseI3D: i, baseJ3D: j, baseK: k }),
    viewport,
    isMaximized: maximizedView !== null,
    maximizedViewport: maximizedView ? { ...viewport, ...maximizedView } : undefined,
    ...listsOf(scene),
  }
}

const kept = new WeakMap<Frame, { parentMode: Mode | null; scene: Scene; view: View | null; result: CoordinateFrame }>()

let last: CoordinateFrame[] = []

export function coordinateFrames({ history: { board }, scenes, maximized }: Pick<AppState, 'history' | 'scenes' | 'maximized'>): CoordinateFrame[] {
  const modes = new Map(board.frames.map(({ id, mode }) => [id, mode]))
  const frames = board.frames.map(frame => {
    const parentMode = (frame.parentId !== null && modes.get(frame.parentId)) || null
    const scene = scenes[frame.id] ?? NOTHING
    const view = maximized?.id === frame.id ? maximized.view : null
    const old = kept.get(frame)
    if (old && old.parentMode === parentMode && old.scene === scene && old.view === view) return old.result
    const result = toCoordinateFrame(frame, parentMode, scene, view)
    kept.set(frame, { parentMode, scene, view, result })
    return result
  })
  if (frames.length !== last.length || frames.some((frame, index) => frame !== last[index])) last = frames
  return last
}
