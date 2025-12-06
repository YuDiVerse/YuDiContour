import * as THREE from 'three'
import type { CoordinateFrame, SurfacePlot, Point3D, CameraState } from '../types'
import { frameToParent3D, parentToFrame3D } from './frameTransforms'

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
 * Evaluate a surface expression (function of x and y) that returns z
 * Similar to evaluateExpression but uses both 'x' and 'y' as variables
 */
function evaluateSurfaceExpression(expression: string, x: number, y: number): number | null {
  // Replace 'x' and 'y' with actual values (use word boundaries to avoid matching in function names)
  let expr = expression.replace(/\bx\b/g, `(${x})`).replace(/\by\b/g, `(${y})`)
  
  // Handle common math functions
  expr = expr.replace(/sin\(/g, 'Math.sin(')
  expr = expr.replace(/cos\(/g, 'Math.cos(')
  expr = expr.replace(/tan\(/g, 'Math.tan(')
  expr = expr.replace(/exp\(/g, 'Math.exp(')
  expr = expr.replace(/log\(/g, 'Math.log(')
  expr = expr.replace(/sqrt\(/g, 'Math.sqrt(')
  expr = expr.replace(/abs\(/g, 'Math.abs(')
  expr = expr.replace(/\*\*/g, '**') // Python's ** is same as JS
  
  // Handle numpy functions that might be used
  expr = expr.replace(/np\./g, 'Math.')
  expr = expr.replace(/numpy\./g, 'Math.')
  
  // Evaluate using Function constructor (safe for our use case)
  try {
    // eslint-disable-next-line no-new-func
    const result = new Function('return ' + expr)()
    if (typeof result === 'number' && !isNaN(result) && isFinite(result)) {
      return result
    }
    return null
  } catch (e) {
    return null
  }
}

/**
 * Generate surface vertices by evaluating the formula over a grid
 * @param surface Surface plot definition
 * @returns 2D array of vertices [row][col] where each vertex is [x, y, z]
 */
function generateSurfaceVertices(surface: SurfacePlot): Point3D[][] {
  const resolution = surface.resolution || 50
  const vertices: Point3D[][] = []
  
  const xStep = (surface.xMax - surface.xMin) / (resolution - 1)
  const yStep = (surface.yMax - surface.yMin) / (resolution - 1)
  
  for (let i = 0; i < resolution; i++) {
    const row: Point3D[] = []
    const y = surface.yMin + i * yStep
    
    for (let j = 0; j < resolution; j++) {
      const x = surface.xMin + j * xStep
      const z = evaluateSurfaceExpression(surface.formula, x, y)
      
      if (z !== null) {
        row.push([x, y, z])
      } else {
        // Invalid point - use NaN to mark it
        row.push([x, y, NaN])
      }
    }
    
    vertices.push(row)
  }
  
  return vertices
}

/**
 * Create a Three.js mesh from surface vertices
 * @param vertices 2D array of vertices
 * @param color Surface color
 * @returns Three.js mesh
 */
function createSurfaceMesh(vertices: Point3D[][], color: string): THREE.Mesh {
  const resolution = vertices.length
  const positions: number[] = []
  const indices: number[] = []
  const colors: number[] = []
  
  // Parse color to RGB
  const colorObj = new THREE.Color(color)
  
  // Flatten vertices and create indices for triangles
  let vertexIndex = 0
  const vertexMap = new Map<string, number>()
  
  for (let i = 0; i < resolution - 1; i++) {
    for (let j = 0; j < resolution - 1; j++) {
      const v0 = vertices[i][j]
      const v1 = vertices[i][j + 1]
      const v2 = vertices[i + 1][j]
      const v3 = vertices[i + 1][j + 1]
      
      // Skip quads with invalid vertices
      if (
        isNaN(v0[2]) || isNaN(v1[2]) || isNaN(v2[2]) || isNaN(v3[2])
      ) {
        continue
      }
      
      // Add vertices and create two triangles per quad
      const addVertex = (v: Point3D): number => {
        const key = `${v[0]},${v[1]},${v[2]}`
        if (vertexMap.has(key)) {
          return vertexMap.get(key)!
        }
        
        positions.push(v[0], v[1], v[2])
        colors.push(colorObj.r, colorObj.g, colorObj.b)
        vertexMap.set(key, vertexIndex)
        return vertexIndex++
      }
      
      const i0 = addVertex(v0)
      const i1 = addVertex(v1)
      const i2 = addVertex(v2)
      const i3 = addVertex(v3)
      
      // First triangle: v0, v1, v2
      indices.push(i0, i1, i2)
      // Second triangle: v1, v3, v2
      indices.push(i1, i3, i2)
    }
  }
  
  // Create geometry
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  
  // Create material
  const material = new THREE.MeshStandardMaterial({
    color: colorObj,
    vertexColors: false,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.7,
  })
  
  return new THREE.Mesh(geometry, material)
}

/**
 * Draw 3D surfaces defined in a frame
 * Surfaces are drawn in frame coordinates and transformed to world coordinates
 * @param scene Three.js scene
 * @param frame The coordinate frame
 * @param _camera Camera state (for future use, e.g., LOD)
 * @param allFrames All frames (for nested frame support)
 * @returns Group containing all surface meshes (so they can be removed later)
 */
export function drawFrameSurfaces3D(
  scene: THREE.Scene,
  frame: CoordinateFrame,
  _camera: CameraState,
  allFrames: CoordinateFrame[] = []
): THREE.Group {
  const group = new THREE.Group()
  
  if (!frame.surfacePlots || frame.surfacePlots.length === 0) {
    return group
  }
  
  // Only render surfaces in 3D mode
  if (frame.mode !== '3d') {
    return group
  }
  
  // Draw each surface
  frame.surfacePlots.forEach((surface: SurfacePlot) => {
    // Use pre-computed vertices if available, otherwise generate from formula
    let vertices = surface.vertices
    if (!vertices) {
      if (!surface.formula) {
        // No formula and no vertices - skip this surface
        return
      }
      vertices = generateSurfaceVertices(surface)
    }
    
    // Create mesh from vertices
    const mesh = createSurfaceMesh(vertices, surface.color)
    
    // Transform mesh vertices from frame coordinates to world coordinates
    // We need to transform each vertex
    const positionAttribute = mesh.geometry.getAttribute('position') as THREE.BufferAttribute
    const positions = positionAttribute.array as Float32Array
    
    for (let i = 0; i < positions.length; i += 3) {
      const framePoint: Point3D = [positions[i], positions[i + 1], positions[i + 2]]
      const worldPoint = frameToWorld3D(framePoint, frame, allFrames)
      positions[i] = worldPoint[0]
      positions[i + 1] = worldPoint[1]
      positions[i + 2] = worldPoint[2]
    }
    
    positionAttribute.needsUpdate = true
    mesh.geometry.computeVertexNormals()
    
    // Add wireframe for better visibility
    const wireframe = new THREE.WireframeGeometry(mesh.geometry)
    const wireframeMaterial = new THREE.LineBasicMaterial({
      color: surface.color,
      opacity: 0.3,
      transparent: true,
    })
    const wireframeLines = new THREE.LineSegments(wireframe, wireframeMaterial)
    
    const surfaceGroup = new THREE.Group()
    surfaceGroup.add(mesh)
    surfaceGroup.add(wireframeLines)
    
    group.add(surfaceGroup)
  })
  
  scene.add(group)
  return group
}

