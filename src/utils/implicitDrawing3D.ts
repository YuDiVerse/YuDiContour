import * as THREE from 'three'
import type { CoordinateFrame, ImplicitSurface3D, Point3D, CameraState } from '../types'
import { frameToParent3D, parentToFrame3D } from './frameTransforms'
import { extractImplicitSurface } from './marchingCubes'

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
 * Create a Three.js mesh from implicit surface vertices and faces
 * @param vertices Array of 3D vertices
 * @param faces Array of triangle faces (each face is [v0, v1, v2])
 * @param color Surface color
 * @returns Three.js mesh
 */
function createImplicitSurfaceMesh(vertices: Point3D[], faces: number[][], color: string): THREE.Mesh {
  const positions: number[] = []
  const indices: number[] = []
  const colors: number[] = []
  
  // Parse color to RGB
  const colorObj = new THREE.Color(color)
  
  // Add vertices
  for (const vertex of vertices) {
    positions.push(vertex[0], vertex[1], vertex[2])
    colors.push(colorObj.r, colorObj.g, colorObj.b)
  }
  
  // Add faces (triangles)
  for (const face of faces) {
    if (face.length === 3) {
      indices.push(face[0], face[1], face[2])
    }
  }
  
  // Create geometry
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  
  // Compute normals - this will handle face winding automatically
  geometry.computeVertexNormals()
  
  // Ensure normals are facing outward by checking and potentially flipping
  // For implicit surfaces, we want normals pointing away from the surface
  // Since marching cubes can have inconsistent winding, we'll use DoubleSide material
  // and ensure normals are computed correctly
  
  // Create material with DoubleSide to render both inside and outside
  const material = new THREE.MeshStandardMaterial({
    color: colorObj,
    vertexColors: false,
    side: THREE.DoubleSide, // Render both sides of the surface
    transparent: true,
    opacity: 0.7,
    flatShading: false, // Use smooth shading for better appearance
  })
  
  return new THREE.Mesh(geometry, material)
}

/**
 * Draw 3D implicit surfaces defined in a frame
 * Surfaces are drawn in frame coordinates and transformed to world coordinates
 * @param scene Three.js scene
 * @param frame The coordinate frame
 * @param _camera Camera state (for future use, e.g., LOD)
 * @param allFrames All frames (for nested frame support)
 * @returns Group containing all implicit surface meshes (so they can be removed later)
 */
export function drawFrameImplicitSurfaces3D(
  scene: THREE.Scene,
  frame: CoordinateFrame,
  _camera: CameraState,
  allFrames: CoordinateFrame[] = []
): THREE.Group {
  const group = new THREE.Group()
  
  if (!frame.implicitSurfaces3D || frame.implicitSurfaces3D.length === 0) {
    return group
  }
  
  // Only render implicit surfaces in 3D mode
  if (frame.mode !== '3d') {
    return group
  }
  
  // Draw each implicit surface
  frame.implicitSurfaces3D.forEach((surface: ImplicitSurface3D) => {
    // Use pre-computed vertices and faces if available, otherwise extract from formula
    let vertices = surface.vertices
    let faces = surface.faces
    
    if (!vertices || !faces || vertices.length === 0 || faces.length === 0) {
      if (!surface.formula) {
        // No formula and no vertices - skip this surface
        return
      }
      
      // Extract surface using marching cubes
      try {
        const result = extractImplicitSurface(
          surface.formula,
          surface.xMin,
          surface.xMax,
          surface.yMin,
          surface.yMax,
          surface.zMin,
          surface.zMax,
          surface.resolution || 20
        )
        vertices = result.vertices
        faces = result.faces
        
        // IMPORTANT: Store the extracted vertices and faces back to the surface object
        // This prevents re-extraction on every render frame
        // Note: We're mutating the surface object, but this is acceptable for caching
        // since the surface data structure is meant to hold this cached data
        surface.vertices = vertices
        surface.faces = faces
      } catch (error) {
        console.error('[drawFrameImplicitSurfaces3D] Error extracting implicit surface:', error)
        return
      }
    }
    
    if (!vertices || !faces || vertices.length === 0 || faces.length === 0) {
      // No surface found
      return
    }
    
    // Create mesh from vertices and faces
    const mesh = createImplicitSurfaceMesh(vertices, faces, surface.color || '#3b82f6')
    
    // Transform mesh vertices from frame coordinates to world coordinates
    // OPTIMIZATION: Only transform if we haven't cached the transformed vertices
    // For now, we transform every time but this is still faster than re-extracting
    const positionAttribute = mesh.geometry.getAttribute('position') as THREE.BufferAttribute
    const positions = positionAttribute.array as Float32Array
    
    // Transform vertices to world coordinates
    for (let i = 0; i < positions.length; i += 3) {
      const framePoint: Point3D = [positions[i], positions[i + 1], positions[i + 2]]
      const worldPoint = frameToWorld3D(framePoint, frame, allFrames)
      positions[i] = worldPoint[0]
      positions[i + 1] = worldPoint[1]
      positions[i + 2] = worldPoint[2]
    }
    
    positionAttribute.needsUpdate = true
    
    // OPTIMIZATION: Only recompute normals once - they don't change during camera movement
    // The normals are computed in createImplicitSurfaceMesh, but we need to recompute
    // after transforming vertices. However, this is expensive, so we should cache it.
    // For now, we'll recompute but this could be optimized further.
    mesh.geometry.computeVertexNormals()
    
    // For implicit surfaces, we want to ensure both sides are visible
    // DoubleSide material should handle this, but we can also ensure normals are correct
    // by checking if we need to flip them based on the surface orientation
    
    // Add wireframe for better visibility
    const wireframe = new THREE.WireframeGeometry(mesh.geometry)
    const wireframeMaterial = new THREE.LineBasicMaterial({
      color: surface.color || '#3b82f6',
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
