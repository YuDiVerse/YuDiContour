import * as THREE from 'three'
import type { Point3D } from '../types'

/**
 * Create a 3D arrow from start to end point
 * @param start Start point [x, y, z]
 * @param end End point [x, y, z]
 * @param color Arrow color (hex number or string)
 * @param thickness Arrow shaft thickness (default: 0.1)
 * @returns ArrowHelper object
 */
export function createArrow3D(
  start: Point3D,
  end: Point3D,
  color: number | string = 0x00ff00,
  thickness: number = 0.1
): THREE.ArrowHelper {
  const startVec = new THREE.Vector3(start[0], start[1], start[2])
  const endVec = new THREE.Vector3(end[0], end[1], end[2])
  
  // Calculate direction and length
  const direction = new THREE.Vector3().subVectors(endVec, startVec)
  const length = direction.length()
  
  if (length < 0.001) {
    // Zero-length vector, return arrow at start point
    return new THREE.ArrowHelper(
      new THREE.Vector3(1, 0, 0),
      startVec,
      thickness * 2,
      color,
      thickness * 2,
      thickness
    )
  }
  
  direction.normalize()
  
  // Convert color to number if string
  const colorNum = typeof color === 'string' ? parseInt(color.replace('#', ''), 16) : color
  
  // Create arrow helper
  const arrowLength = length
  const headLength = Math.min(length * 0.2, 0.5)
  const headWidth = headLength * 0.5
  
  return new THREE.ArrowHelper(
    direction,
    startVec,
    arrowLength,
    colorNum,
    headLength,
    headWidth
  )
}

/**
 * Create a 3D line from an array of points
 * @param points Array of 3D points
 * @param color Line color (hex number or string)
 * @param width Line width (note: WebGL doesn't support line width, this is for future use)
 * @returns Line object
 */
export function createLine3D(
  points: Point3D[],
  color: number | string = 0xffffff,
  _width: number = 1 // Note: WebGL doesn't support line width, parameter kept for API consistency
): THREE.Line {
  if (points.length === 0) {
    throw new Error('createLine3D: points array cannot be empty')
  }
  
  // Convert points to Vector3 array
  const vertices = points.map(p => new THREE.Vector3(p[0], p[1], p[2]))
  
  // Create geometry
  const geometry = new THREE.BufferGeometry().setFromPoints(vertices)
  
  // Convert color to number if string
  const colorNum = typeof color === 'string' ? parseInt(color.replace('#', ''), 16) : color
  
  // Create material
  // Note: linewidth is not supported in WebGL, so we use LineBasicMaterial
  const material = new THREE.LineBasicMaterial({ color: colorNum })
  
  return new THREE.Line(geometry, material)
}

/**
 * Create a 3D surface mesh from a 2D array of vertices
 * @param vertices 2D array of 3D points forming a grid
 * @param color Surface color (hex number or string)
 * @param opacity Opacity (0 to 1, default: 1)
 * @returns Mesh object
 */
export function createSurface3D(
  vertices: Point3D[][],
  color: number | string = 0x00ff00,
  opacity: number = 1
): THREE.Mesh {
  if (vertices.length === 0 || vertices[0].length === 0) {
    throw new Error('createSurface3D: vertices array cannot be empty')
  }
  
  // Convert vertices to flat array
  const flatVertices: number[] = []
  for (const row of vertices) {
    for (const point of row) {
      flatVertices.push(point[0], point[1], point[2])
    }
  }
  
  // Create geometry
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(flatVertices, 3))
  
  // Calculate indices for triangular faces
  const indices: number[] = []
  const rows = vertices.length
  const cols = vertices[0].length
  
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j
      const b = i * cols + (j + 1)
      const c = (i + 1) * cols + j
      const d = (i + 1) * cols + (j + 1)
      
      // Two triangles per quad
      indices.push(a, b, c)
      indices.push(b, d, c)
    }
  }
  
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  
  // Convert color to number if string
  const colorNum = typeof color === 'string' ? parseInt(color.replace('#', ''), 16) : color
  
  // Create material
  const material = new THREE.MeshStandardMaterial({
    color: colorNum,
    opacity,
    transparent: opacity < 1,
    side: THREE.DoubleSide,
  })
  
  return new THREE.Mesh(geometry, material)
}

/**
 * Create a 3D point (as a small sphere)
 * @param position Point position [x, y, z]
 * @param color Point color (hex number or string)
 * @param size Point size/radius (default: 0.1)
 * @returns Points object (using instanced points for efficiency)
 */
export function createPoint3D(
  position: Point3D,
  color: number | string = 0xffffff,
  size: number = 0.1
): THREE.Points {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([position[0], position[1], position[2]], 3))
  
  // Convert color to number if string
  const colorNum = typeof color === 'string' ? parseInt(color.replace('#', ''), 16) : color
  
  const material = new THREE.PointsMaterial({
    color: colorNum,
    size,
    sizeAttenuation: true,
  })
  
  return new THREE.Points(geometry, material)
}

/**
 * Create multiple 3D points efficiently
 * @param positions Array of point positions
 * @param color Point color (hex number or string)
 * @param size Point size/radius (default: 0.1)
 * @returns Points object
 */
export function createPoints3D(
  positions: Point3D[],
  color: number | string = 0xffffff,
  size: number = 0.1
): THREE.Points {
  if (positions.length === 0) {
    throw new Error('createPoints3D: positions array cannot be empty')
  }
  
  const flatPositions: number[] = []
  for (const pos of positions) {
    flatPositions.push(pos[0], pos[1], pos[2])
  }
  
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(flatPositions, 3))
  
  // Convert color to number if string
  const colorNum = typeof color === 'string' ? parseInt(color.replace('#', ''), 16) : color
  
  const material = new THREE.PointsMaterial({
    color: colorNum,
    size,
    sizeAttenuation: true,
  })
  
  return new THREE.Points(geometry, material)
}

/**
 * Create 3D text label (using sprite for simplicity)
 * Note: Full 3D text geometry requires font loading, so we use sprites for now
 * @param text Text string
 * @param position Position [x, y, z]
 * @param color Text color (hex number or string)
 * @param size Font size in pixels (default: 32)
 * @returns Sprite object
 */
export function createText3D(
  text: string,
  position: Point3D,
  color: number | string = 0xffffff,
  size: number = 32
): THREE.Sprite {
  // Create canvas for text texture
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) {
    throw new Error('createText3D: Could not get canvas context')
  }
  
  // Set canvas size
  canvas.width = size * 4
  canvas.height = size * 2
  
  // Draw text
  context.fillStyle = typeof color === 'string' ? color : `#${color.toString(16).padStart(6, '0')}`
  context.font = `${size}px Arial`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(text, canvas.width / 2, canvas.height / 2)
  
  // Create texture from canvas
  const texture = new THREE.CanvasTexture(canvas)
  texture.needsUpdate = true
  
  // Create sprite material
  const spriteMaterial = new THREE.SpriteMaterial({ map: texture })
  
  // Create sprite
  const sprite = new THREE.Sprite(spriteMaterial)
  sprite.position.set(position[0], position[1], position[2])
  sprite.scale.set(size / 100, size / 100, 1) // Scale sprite appropriately
  
  return sprite
}

/**
 * Update a Three.js object's position
 * @param object Three.js object (Object3D)
 * @param newPosition New position [x, y, z]
 */
export function updateObject3DPosition(
  object: THREE.Object3D,
  newPosition: Point3D
): void {
  object.position.set(newPosition[0], newPosition[1], newPosition[2])
}

/**
 * Update a Three.js object's color
 * @param object Three.js object with material
 * @param color New color (hex number or string)
 */
export function updateObject3DColor(
  object: THREE.Object3D,
  color: number | string
): void {
  const colorNum = typeof color === 'string' ? parseInt(color.replace('#', ''), 16) : color
  
  if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points) {
    if (object.material instanceof THREE.Material) {
      if ('color' in object.material) {
        (object.material as any).color.setHex(colorNum)
      }
    } else if (Array.isArray(object.material)) {
      for (const mat of object.material) {
        if ('color' in mat) {
          (mat as any).color.setHex(colorNum)
        }
      }
    }
  } else if (object instanceof THREE.ArrowHelper) {
    // ArrowHelper has separate materials for line and cone
    if (object.line.material instanceof THREE.Material && 'color' in object.line.material) {
      (object.line.material as any).color.setHex(colorNum)
    }
    if (object.cone.material instanceof THREE.Material && 'color' in object.cone.material) {
      (object.cone.material as any).color.setHex(colorNum)
    }
  }
}

/**
 * Create a standard 3D material
 * @param color Material color (hex number or string)
 * @param opacity Opacity (0 to 1, default: 1)
 * @param wireframe Whether to render as wireframe (default: false)
 * @returns MeshStandardMaterial
 */
export function createMaterial3D(
  color: number | string = 0xffffff,
  opacity: number = 1,
  wireframe: boolean = false
): THREE.MeshStandardMaterial {
  const colorNum = typeof color === 'string' ? parseInt(color.replace('#', ''), 16) : color
  
  return new THREE.MeshStandardMaterial({
    color: colorNum,
    opacity,
    transparent: opacity < 1,
    wireframe,
  })
}

/**
 * Create a line material for 3D lines
 * @param color Line color (hex number or string)
 * @param width Line width (note: not supported in WebGL, kept for API consistency)
 * @returns LineBasicMaterial
 */
export function createLineMaterial3D(
  color: number | string = 0xffffff,
  _width: number = 1 // Note: WebGL doesn't support line width, parameter kept for API consistency
): THREE.LineBasicMaterial {
  const colorNum = typeof color === 'string' ? parseInt(color.replace('#', ''), 16) : color
  
  // Note: linewidth is not supported in WebGL, so we ignore the width parameter
  return new THREE.LineBasicMaterial({ color: colorNum })
}

