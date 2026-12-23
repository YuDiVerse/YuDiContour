import * as THREE from 'three'
import type { CurveObject, MeshObject } from '../core/board/scene'
import type { Affine } from '../core/math/affine'
import { cross, type Vec3 } from '../core/math/vec'
import type { CoordinateFrame } from '../types'
import { frameToWorld } from './frameSpace'
import { materialColour } from './rendering3D'

/** Curves and surfaces of the 3D frames. The worker calculated them, so this only makes the objects of Three.js. */

/** `origin + B·c` for every point of a flat array. */
function transform(points: Float64Array, { origin, basis: [i, j, k] }: Affine<Vec3>): THREE.BufferAttribute {
  const result = new Float32Array(points.length)
  for (let at = 0; at < points.length; at += 3) {
    const [a, b, c] = [points[at], points[at + 1], points[at + 2]]
    for (let axis = 0; axis < 3; axis++) result[at + axis] = origin[axis] + a * i[axis] + b * j[axis] + c * k[axis]
  }
  return new THREE.BufferAttribute(result, 3)
}

/** Base vectors that are not at right angles turn a normal in another way than a point. */
function transformNormals(normals: Float64Array, { basis: [i, j, k] }: Affine<Vec3>): THREE.BufferAttribute {
  const attribute = transform(normals, { origin: [0, 0, 0], basis: [cross(j, k), cross(k, i), cross(i, j)] })
  const values = attribute.array
  for (let at = 0; at < values.length; at += 3) {
    const size = Math.hypot(values[at], values[at + 1], values[at + 2]) || 1
    for (let axis = 0; axis < 3; axis++) values[at + axis] /= size
  }
  return attribute
}

/** Every side of the triangles once. */
function sidesOf(triangles: Uint32Array, count: number): Uint32Array {
  const seen = new Set<number>()
  const sides: number[] = []
  for (let at = 0; at < triangles.length; at += 3) {
    for (let corner = 0; corner < 3; corner++) {
      const [a, b] = [triangles[at + corner], triangles[at + (corner + 1) % 3]]
      const key = Math.min(a, b) * count + Math.max(a, b)
      if (seen.has(key)) continue
      seen.add(key)
      sides.push(a, b)
    }
  }
  return Uint32Array.from(sides)
}

function surface({ positions, normals, triangles, color }: MeshObject, toWorld: Affine<Vec3>): THREE.Object3D[] {
  const points = transform(positions, toWorld)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', points)
  geometry.setAttribute('normal', transformNormals(normals, toWorld))
  geometry.setIndex(new THREE.BufferAttribute(triangles, 1))
  const wires = new THREE.BufferGeometry()
  wires.setAttribute('position', points)
  wires.setIndex(new THREE.BufferAttribute(sidesOf(triangles, positions.length / 3), 1))
  return [
    new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ ...materialColour(color, 0.7), side: THREE.DoubleSide })),
    new THREE.LineSegments(wires, new THREE.LineBasicMaterial(materialColour(color, 0.3))),
  ]
}

function curve({ points, ends, color }: CurveObject, toWorld: Affine<Vec3>): THREE.Object3D {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', transform(points, toWorld))
  const pieces: number[] = []
  let from = 0
  for (const end of ends) {
    for (let index = from + 1; index < end; index++) pieces.push(index - 1, index)
    from = end
  }
  geometry.setIndex(pieces)
  return new THREE.LineSegments(geometry, new THREE.LineBasicMaterial(materialColour(color)))
}

/** Adds the curves and surfaces of a frame. The caller removes the group later. */
export function drawFramePlots3D(scene: THREE.Scene, frame: CoordinateFrame, allFrames: CoordinateFrame[]): THREE.Group {
  const group = new THREE.Group()
  const toWorld = frameToWorld(frame, allFrames)
  for (const one of frame.curves) if (one.dimension === 3 && one.ends.length > 0) group.add(curve(one, toWorld))
  for (const one of frame.meshes) if (one.triangles.length > 0) group.add(...surface(one, toWorld))
  scene.add(group)
  return group
}
