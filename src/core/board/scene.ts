import type { Lines } from '../math/lines'
import type { Mesh } from '../math/isosurface'
import type { Vec } from '../math/vec'
import { parseColour } from './colour'
import { LIMITS } from './limits'

/**
 * What the code of a frame draws. It can be calculated again, so it is not part of the board. It comes
 * from the sandbox, where code of strangers runs, so the app checks it before it is used.
 */

interface FromCode {
  /** The line of the code that drew it, from 1. The object list uses it to change and delete the object. */
  line?: number
}

interface Drawn extends FromCode {
  /** `#rrggbb`, or `#rrggbbaa` when it is transparent. */
  color: string
}

export interface VectorObject extends Drawn {
  type: 'vector'
  start: Vec
  end: Vec
}

/** The parallelogram or parallelepiped of the columns of a matrix. */
export interface DeterminantObject extends Drawn {
  type: 'determinant'
  dimension: 2 | 3
  vectors: Vec[]
  determinant: number
}

export interface FormulaObject extends FromCode {
  type: 'formula'
  /** Without a colour it is the colour of text, which depends on the theme. */
  color?: string
  /** LaTeX */
  formula: string
  position: Vec
  /** In pixels. */
  size?: number
}

/** Single points in a flat array, `dimension` numbers for each. */
export interface PointsObject extends Drawn {
  type: 'points'
  dimension: 2 | 3
  points: Float64Array
  /** The diameter in pixels. */
  size: number
}

export interface CurveObject extends Drawn, Lines {
  type: 'curve'
  source: 'plot' | 'plot_parametric' | 'plot_implicit'
}

export interface MeshObject extends Mesh, FromCode {
  type: 'mesh'
  source: 'plot_surface' | 'plot_implicit_3d'
  /** Without a colour it is coloured by height. */
  color?: string
  /** Lines at round coordinates. */
  grid: boolean
}

export type SceneObject = VectorObject | DeterminantObject | FormulaObject | PointsObject | CurveObject | MeshObject
export type Scene = readonly SceneObject[]
export type SceneObjectOf<T extends SceneObject['type']> = Extract<SceneObject, { type: T }>

/** How many points an object has, for the limit of a run. */
export function pointCount(object: SceneObject): number {
  if (object.type === 'curve' || object.type === 'points') return object.points.length / object.dimension
  return object.type === 'mesh' ? object.positions.length / 3 : 0
}

/** How much LaTeX an object has, for the limit of a run. */
export const formulaLength = (object: SceneObject): number => (object.type === 'formula' ? object.formula.length : 0)

/** The memory of the large arrays, which a message can hand over without a copy. */
export function buffersOf(scene: Scene): ArrayBuffer[] {
  return scene.flatMap(object => {
    if (object.type === 'curve') return [object.points.buffer, object.ends.buffer]
    if (object.type === 'points') return [object.points.buffer]
    return object.type === 'mesh' ? [object.positions.buffer, object.normals.buffer, object.triangles.buffer] : []
  }) as ArrayBuffer[]
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const isAmount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const isPoint = (value: unknown, sizes = [2, 3]): value is number[] =>
  Array.isArray(value) && sizes.includes(value.length) && value.every(isAmount)

/** A loop, because `every` is ten times slower on a million numbers. */
function areFinite(values: Float64Array): boolean {
  for (let index = 0; index < values.length; index++) if (!Number.isFinite(values[index])) return false
  return true
}

function isCurve({ source, dimension, points, ends }: Record<string, unknown>): boolean {
  if (source !== 'plot' && source !== 'plot_parametric' && source !== 'plot_implicit') return false
  if (dimension !== 2 && dimension !== 3) return false
  if (!(points instanceof Float64Array && ends instanceof Uint32Array)) return false
  let last = 0
  for (const end of ends) {
    if (end <= last) return false
    last = end
  }
  return points.length === last * dimension && areFinite(points)
}

function isPoints({ dimension, points, size }: Record<string, unknown>): boolean {
  return (dimension === 2 || dimension === 3) && isAmount(size) && size > 0 &&
    points instanceof Float64Array && points.length % dimension === 0 && areFinite(points)
}

function isMesh({ source, positions, normals, triangles, grid }: Record<string, unknown>): boolean {
  if (typeof grid !== 'boolean') return false
  if (source !== 'plot_surface' && source !== 'plot_implicit_3d') return false
  if (!(positions instanceof Float64Array && normals instanceof Float64Array && triangles instanceof Uint32Array)) return false
  if (positions.length % 3 !== 0 || normals.length !== positions.length || triangles.length % 3 !== 0) return false
  const count = positions.length / 3
  // A closed surface has two triangles for each point
  if (triangles.length > 9 * count) return false
  for (let index = 0; index < triangles.length; index++) if (triangles[index] >= count) return false
  return areFinite(positions) && areFinite(normals)
}

function isSceneObject(value: unknown): value is SceneObject {
  if (!isObject(value)) return false
  if (value.line !== undefined && !(Number.isSafeInteger(value.line) && (value.line as number) > 0)) return false
  const hasNoColour = (value.type === 'formula' || value.type === 'mesh') && value.color === undefined
  if (!hasNoColour && (typeof value.color !== 'string' || parseColour(value.color) !== value.color)) return false
  switch (value.type) {
    case 'vector':
      return isPoint(value.start) && isPoint(value.end, [value.start.length])
    case 'determinant': {
      const { dimension, vectors, determinant } = value
      return (dimension === 2 || dimension === 3) && isAmount(determinant) &&
        Array.isArray(vectors) && vectors.length === dimension && vectors.every(vector => isPoint(vector, [dimension]))
    }
    case 'formula':
      return typeof value.formula === 'string' && value.formula.length <= LIMITS.formulaLength && isPoint(value.position) &&
        (value.size === undefined || (isAmount(value.size) && value.size > 0))
    case 'points': return isPoints(value)
    case 'curve': return isCurve(value)
    case 'mesh': return isMesh(value)
    default: return false
  }
}

/** True when the value is a scene within the limits, whatever the sandbox sent. */
export function isScene(value: unknown): value is Scene {
  if (!Array.isArray(value) || value.length > LIMITS.objectsPerRun || !value.every(isSceneObject)) return false
  const scene: Scene = value
  return scene.reduce((sum, object) => sum + pointCount(object), 0) <= LIMITS.pointsPerRun &&
    scene.reduce((sum, object) => sum + formulaLength(object), 0) <= LIMITS.formulaCharacters
}
