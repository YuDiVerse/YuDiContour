import * as THREE from 'three'
import type { CoordinateFrame, DeterminantFill, Point3D, CameraState } from '../types'
import { isPoint3D } from '../types'
import { frameToParent3D, parentToFrame3D } from './frameTransforms'
import { createMaterial3D } from './rendering3D'

/**
 * Transform a 3D point from frame coordinates to world coordinates
 * Recursively transforms through all parent frames for nested frames
 */
function frameToWorld3D(point: Point3D, frame: CoordinateFrame, allFrames: CoordinateFrame[]): Point3D {
  // If this frame has a parent, transform through the parent first
  if (frame.parentFrameId) {
    const parentFrame = allFrames.find(f => f.id === frame.parentFrameId)
    if (parentFrame) {
      // Transform point from this frame's coordinate system to parent's coordinate system
      // Step 1: Convert from this frame's coordinates to parent's world coordinates
      const parentWorldPoint = frameToParent3D(point, frame)
      
      // Step 2: Convert from parent's world coordinates to parent's frame coordinates
      const parentFramePoint = parentToFrame3D(parentWorldPoint, parentFrame)
      
      // Step 3: Recursively transform through parent
      return frameToWorld3D(parentFramePoint, parentFrame, allFrames)
    }
  }
  
  // No parent (or parent not found), transform directly to world coordinates
  return frameToParent3D(point, frame)
}

/**
 * Calculate the 8 vertices of a parallelepiped formed by three vectors
 * The parallelepiped is formed by:
 * - v0 = [0, 0, 0] (origin)
 * - v1 = vector1
 * - v2 = vector2
 * - v3 = vector3
 * - v4 = vector1 + vector2
 * - v5 = vector1 + vector3
 * - v6 = vector2 + vector3
 * - v7 = vector1 + vector2 + vector3
 * 
 * @param vector1 First column vector
 * @param vector2 Second column vector
 * @param vector3 Third column vector
 * @returns Array of 8 vertices
 */
export function calculateParallelepipedVertices(
  vector1: Point3D,
  vector2: Point3D,
  vector3: Point3D
): Point3D[] {
  const v0: Point3D = [0, 0, 0] // Origin
  const v1: Point3D = [vector1[0], vector1[1], vector1[2]] // vector1 endpoint
  const v2: Point3D = [vector2[0], vector2[1], vector2[2]] // vector2 endpoint
  const v3: Point3D = [vector3[0], vector3[1], vector3[2]] // vector3 endpoint
  const v4: Point3D = [vector1[0] + vector2[0], vector1[1] + vector2[1], vector1[2] + vector2[2]] // vector1 + vector2
  const v5: Point3D = [vector1[0] + vector3[0], vector1[1] + vector3[1], vector1[2] + vector3[2]] // vector1 + vector3
  const v6: Point3D = [vector2[0] + vector3[0], vector2[1] + vector3[1], vector2[2] + vector3[2]] // vector2 + vector3
  const v7: Point3D = [
    vector1[0] + vector2[0] + vector3[0],
    vector1[1] + vector2[1] + vector3[1],
    vector1[2] + vector2[2] + vector3[2]
  ] // vector1 + vector2 + vector3
  
  return [v0, v1, v2, v3, v4, v5, v6, v7]
}

/**
 * Create a wireframe for the parallelepiped edges
 * @param vertices Array of 8 vertices
 * @param color Edge color (hex string)
 * @returns Three.js line segments
 */
function createParallelepipedWireframe(vertices: Point3D[], color: string): THREE.LineSegments {
  // Convert color hex string to number
  const colorNum = parseInt(color.replace('#', '').substring(0, 6), 16)
  
  // Define edges (12 edges of a parallelepiped)
  const edges: number[] = [
    // Bottom face edges
    0, 1,  1, 4,  4, 2,  2, 0,
    // Top face edges
    3, 5,  5, 7,  7, 6,  6, 3,
    // Vertical edges
    0, 3,  1, 5,  4, 7,  2, 6,
  ]
  
  const geometry = new THREE.BufferGeometry()
  const positions: number[] = []
  for (const vertex of vertices) {
    positions.push(vertex[0], vertex[1], vertex[2])
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(edges)
  
  const material = new THREE.LineBasicMaterial({ color: colorNum })
  
  return new THREE.LineSegments(geometry, material)
}

/**
 * Draw 3D determinant fills defined in a frame
 * Supports both 2D parallelograms (projected to frame plane) and 3D parallelepipeds
 * @param scene Three.js scene
 * @param frame The coordinate frame
 * @param _camera Camera state (for future use, e.g., LOD)
 * @param allFrames All frames (for nested frame support)
 * @returns Group containing all determinant fill meshes
 */
export function drawFrameDeterminantFills3D(
  scene: THREE.Scene,
  frame: CoordinateFrame,
  _camera: CameraState,
  allFrames: CoordinateFrame[] = []
): THREE.Group {
  const group = new THREE.Group()
  
  if (!frame.determinantFills || frame.determinantFills.length === 0) {
    return group
  }
  
  // Only render in 3D mode
  if (frame.mode !== '3d') {
    return group
  }
  
  // Draw each determinant fill
  frame.determinantFills.forEach((fill: DeterminantFill) => {
    try {
      if (fill.dimension === 2) {
        // Handle 2D parallelogram: project to frame's baseI-baseJ plane
        const vector1 = fill.vector1 as Point3D | [number, number]
        const vector2 = fill.vector2 as Point3D | [number, number]
        
        // Convert to 3D if needed (set z=0)
        const v1: Point3D = isPoint3D(vector1) ? vector1 : [vector1[0], vector1[1], 0]
        const v2: Point3D = isPoint3D(vector2) ? vector2 : [vector2[0], vector2[1], 0]
        
        // Create a parallelogram mesh (4 vertices)
        const v0: Point3D = [0, 0, 0]
        const v3: Point3D = [v1[0] + v2[0], v1[1] + v2[1], v1[2] + v2[2]]
        
        const vertices: Point3D[] = [v0, v1, v3, v2]
        
        // Create geometry for parallelogram
        const geometry = new THREE.BufferGeometry()
        const positions: number[] = []
        for (const vertex of vertices) {
          positions.push(vertex[0], vertex[1], vertex[2])
        }
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
        
        // Two triangles for the parallelogram
        const indices = [0, 1, 3,  1, 2, 3]
        geometry.setIndex(indices)
        geometry.computeVertexNormals()
        
        // Convert color
        const colorNum = parseInt(fill.color.replace('#', '').substring(0, 6), 16)
        const alpha = fill.color.length > 7 ? parseInt(fill.color.substring(7, 9), 16) / 255 : 0.5
        const material = createMaterial3D(colorNum, alpha, false)
        
        const mesh = new THREE.Mesh(geometry, material)
        
        // Transform to world coordinate system (handles nested frames)
        const transformedVertices = vertices.map(v => frameToWorld3D(v, frame, allFrames))
        mesh.position.set(0, 0, 0)
        // Note: We need to transform the vertices themselves, not just position
        // For now, we'll create the mesh in world coordinates directly
        const worldGeometry = new THREE.BufferGeometry()
        const worldPositions: number[] = []
        for (const vertex of transformedVertices) {
          worldPositions.push(vertex[0], vertex[1], vertex[2])
        }
        worldGeometry.setAttribute('position', new THREE.Float32BufferAttribute(worldPositions, 3))
        worldGeometry.setIndex(indices)
        worldGeometry.computeVertexNormals()
        
        const worldMesh = new THREE.Mesh(worldGeometry, material)
        group.add(worldMesh)
        
        // Add wireframe edges
        const edgeIndices = [0, 1,  1, 2,  2, 3,  3, 0]
        const edgeGeometry = new THREE.BufferGeometry()
        edgeGeometry.setAttribute('position', new THREE.Float32BufferAttribute(worldPositions, 3))
        edgeGeometry.setIndex(edgeIndices)
        const edgeMaterial = new THREE.LineBasicMaterial({ color: colorNum })
        const edges = new THREE.LineSegments(edgeGeometry, edgeMaterial)
        group.add(edges)
        
      } else if (fill.dimension === 3 && fill.vector3) {
        // Handle 3D parallelepiped
        const vector1 = fill.vector1 as Point3D
        const vector2 = fill.vector2 as Point3D
        const vector3 = fill.vector3
        
        // Calculate vertices in frame coordinates
        const vertices = calculateParallelepipedVertices(vector1, vector2, vector3)
        
        // Transform vertices to world coordinates (handles nested frames)
        const worldVertices = vertices.map(v => frameToWorld3D(v, frame, allFrames))
        
        // Create mesh with transformed vertices
        const geometry = new THREE.BufferGeometry()
        const positions: number[] = []
        for (const vertex of worldVertices) {
          positions.push(vertex[0], vertex[1], vertex[2])
        }
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
        
        // Define faces (same indices as before)
        const indices: number[] = [
          // Bottom face
          0, 1, 4,  0, 4, 2,
          // Top face
          3, 5, 7,  3, 7, 6,
          // Front face
          0, 2, 6,  0, 6, 3,
          // Back face
          1, 4, 7,  1, 7, 5,
          // Left face
          0, 3, 5,  0, 5, 1,
          // Right face
          2, 6, 7,  2, 7, 4,
        ]
        
        geometry.setIndex(indices)
        geometry.computeVertexNormals()
        
        // Create material
        const colorNum = parseInt(fill.color.replace('#', '').substring(0, 6), 16)
        const alpha = fill.color.length > 7 ? parseInt(fill.color.substring(7, 9), 16) / 255 : 0.5
        const material = createMaterial3D(colorNum, alpha, false)
        
        const mesh = new THREE.Mesh(geometry, material)
        group.add(mesh)
        
        // Add wireframe edges
        const edges = createParallelepipedWireframe(worldVertices, fill.color)
        group.add(edges)
      }
    } catch (error) {
      // If drawing fails, skip this determinant fill
      console.warn('[drawFrameDeterminantFills3D] Failed to draw determinant fill:', fill, error)
    }
  })
  
  // Add group to scene
  scene.add(group)
  return group
}

