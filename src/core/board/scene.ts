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
  /** What it shows, when one call draws several objects that belong together. All of them have the same text. */
  about?: string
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

/** Many vectors in a flat array: the start and the end of each, with `dimension` numbers. */
export interface ArrowsObject extends Drawn {
  type: 'arrows'
  dimension: 2 | 3
  points: Float64Array
}

/** Filled polygons in the plane. `points` has two numbers for each corner, and `ends` says after which corner a polygon ends. */
export interface AreaObject extends Drawn {
  type: 'area'
  points: Float64Array
  ends: Uint32Array
}

export interface CurveObject extends Drawn, Lines {
  type: 'curve'
  /** `drawn`: Python made the points, so they stay the same after a zoom. */
  source: 'plot' | 'plot_parametric' | 'plot_implicit' | 'drawn'
}

export interface MeshObject extends Mesh, FromCode {
  type: 'mesh'
  source: 'plot_surface' | 'plot_implicit_3d' | 'drawn'
  /** Without a colour it is coloured by height. */
  color?: string
  /** Lines at round coordinates. */
  grid: boolean
}

export type SceneObject =
  | VectorObject | DeterminantObject | FormulaObject | PointsObject | ArrowsObject | AreaObject | CurveObject | MeshObject
export type Scene = readonly SceneObject[]
export type SceneObjectOf<T extends SceneObject['type']> = Extract<SceneObject, { type: T }>

/** How many points an object has, for the limit of a run. */
export function pointCount(object: SceneObject): number {
  if (object.type === 'curve' || object.type === 'points' || object.type === 'arrows') return object.points.length / object.dimension
  if (object.type === 'area') return object.points.length / 2
  return object.type === 'mesh' ? object.positions.length / 3 : 0
}

/** How much LaTeX an object has, for the limit of a run. */
export const formulaLength = (object: SceneObject): number => (object.type === 'formula' ? object.formula.length : 0)

/** The memory of the large arrays, which a message can hand over without a copy. */
export function buffersOf(scene: Scene): ArrayBuffer[] {
  return scene.flatMap(object => {
    if (object.type === 'curve' || object.type === 'area') return [object.points.buffer, object.ends.buffer]
    if (object.type === 'points' || object.type === 'arrows') return [object.points.buffer]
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

const CURVE_SOURCES: readonly unknown[] = ['plot', 'plot_parametric', 'plot_implicit', 'drawn'] satisfies CurveObject['source'][]
const MESH_SOURCES: readonly unknown[] = ['plot_surface', 'plot_implicit_3d', 'drawn'] satisfies MeshObject['source'][]

/** Points in parts, each of which ends after another point than the one before. */
function areParts({ points, ends }: Record<string, unknown>, dimension: number): boolean {
  if (!(points instanceof Float64Array && ends instanceof Uint32Array)) return false
  let last = 0
  for (const end of ends) {
    if (end <= last) return false
    last = end
  }
  return points.length === last * dimension && areFinite(points)
}

const isCurve = (value: Record<string, unknown>) =>
  CURVE_SOURCES.includes(value.source) && (value.dimension === 2 || value.dimension === 3) && areParts(value, value.dimension)

const isArrows = ({ dimension, points }: Record<string, unknown>) =>
  (dimension === 2 || dimension === 3) && points instanceof Float64Array && points.length % (2 * dimension) === 0 && areFinite(points)

function isPoints({ dimension, points, size }: Record<string, unknown>): boolean {
  return (dimension === 2 || dimension === 3) && isAmount(size) && size > 0 &&
    points instanceof Float64Array && points.length % dimension === 0 && areFinite(points)
}

function isMesh({ source, positions, normals, triangles, grid }: Record<string, unknown>): boolean {
  if (typeof grid !== 'boolean') return false
  if (!MESH_SOURCES.includes(source)) return false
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
  if (value.about !== undefined && !(typeof value.about === 'string' && value.about.length <= LIMITS.aboutLength)) return false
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
    case 'arrows': return isArrows(value)
    case 'area': return areParts(value, 2)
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
